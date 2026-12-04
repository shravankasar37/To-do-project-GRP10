import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export type Permission = 'view_tasks' | 'view_users';
interface SessionUser { group_name?: string | null; permissions?: Permission[]; portal?: 'user' | 'admin'; id: number; name: string; email: string; role: 'user' | 'admin' }
export interface User extends SessionUser { is_active: boolean; group_name: string }
export interface ReportItem { id: number; title: string; due_date: string | null; completed_at?: string }
export interface TaskReport {
  user: {id:number; name:string}; start:string; end:string; zone:string; generated_at:string;
  completed_count:number; with_deadlines:number; on_time:number; overdue_count:number;
  completed:ReportItem[]; overdue:ReportItem[];
}
export interface Activity { event:string; occurred_at:string; previous_due:string|null; due_date:string|null }
export interface Draft {
  recurrence?: 'daily' | 'weekly' | 'monthly' | null;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'completed';
  due_date: string | null;
}
export interface Notification {
  title: string;
  id: number;
  message: string;
  created_at: string;
  read_at: string | null;
}
export type AiMode = 'draft' | 'clarify' | 'duplicates';
export interface AiResult {
  name: 'Gemini' | 'Groq';
  model: string;
  timeMs?: number;
  draft?: Draft;
  question?: string | null;
  duplicate?: Pick<Task, 'id' | 'title' | 'due_date'> | null;
  reason?: string;
  error?: string;
}
export interface Task extends Draft { id: number; user_id: number }
export type Provider = 'gemini' | 'groq';
export interface AiInfo {
  mock: boolean;
  providers: Record<Provider, { label: string; model: string; configured: boolean }>;
  features: { id: string; label: string }[];
}
export interface AiResponse { feature: string; provider: Provider; model: string; elapsedMs: number; mock: boolean; result: any }
export interface AiStat { feature: string; provider: Provider; runs: number; ok_runs: number; avg_ms: number | null; min_ms: number | null; max_ms: number | null }
export interface AiPriorityItem {
  taskId: number;
  taskTitle: string;
  currentPriority: Task['priority'];
  dueDate: string | null;
  rank: number;
  suggestedPriority: 'High' | 'Medium' | 'Low';
  reason: string;
}

export interface AiPrioritizerResponse {
  provider: Provider;
  model: string;
  elapsedMs: number;
  result: AiPriorityItem[];
}

interface Session { token: string; user: SessionUser }
const sessionKey = 'grp10.todo.session';

function validSession(value: Session | null): value is Session {
  return typeof value?.token === 'string' && value.token.length > 0
    && Number.isInteger(value.user?.id) && typeof value.user.name === 'string'
    && typeof value.user.email === 'string' && ['user', 'admin'].includes(value.user.role);
}

@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);
  session: Session | null = this.restoreSession();

  private restoreSession(): Session | null {
    try {
      const saved = JSON.parse(sessionStorage.getItem(sessionKey) ?? 'null');
      if (validSession(saved)) return saved;
      sessionStorage.removeItem(sessionKey);
    } catch { /* Missing or inaccessible storage starts a signed-out session. */ }
    return null;
  }

  logout() {
    this.session = null;
    try { sessionStorage.removeItem(sessionKey); }
    catch { /* Storage can be disabled by the browser. */ }
  }

  register(name: string, email: string, password: string, group: string) {
    return firstValueFrom(this.http.post('/api/auth/register', {name, email, password, group}));
  }

  async login(email: string, password: string, portal: SessionUser['role']) {
    const result = await firstValueFrom(this.http.post<Session>('/api/auth/login', {email, password, portal}));
    if (!validSession(result)) {
      throw new Error('The login response is missing a token or a recognised role.');
    }
    const {id, name, role, permissions} = result.user;
    this.session = {token: result.token, user: {id, name, email: result.user.email, role, permissions, portal, group_name: result.user.group_name}};
    try { sessionStorage.setItem(sessionKey, JSON.stringify(this.session)); }
    catch { /* The current page still works when storage is unavailable. */ }
  }

  private request<T>(method: string, path: string, body?: unknown, timeout?: number) {
    return firstValueFrom(this.http.request<T>(method, '/api' + path, {
      body, timeout, headers: {Authorization: 'Bearer ' + this.session?.token}
    }));
  }

  async updateProfile(changes: { name?: string; group_name?: string | null }) {
    const user = await this.request<SessionUser>('PATCH', '/auth/me', changes);
    if (this.session) { this.session.user = {...this.session.user, name: user.name, group_name: user.group_name}; try { sessionStorage.setItem(sessionKey, JSON.stringify(this.session)); } catch { /* Session storage may be disabled. */ } }
    return user;
  }
  changePassword(current_password: string, new_password: string) {
    return this.request<{message: string}>('PATCH', '/auth/password', {current_password, new_password});
  }

  notifications() { return this.request<Notification[]>('GET', '/notifications'); }
  markNotificationsRead(ids: number[]) { return this.request('PATCH', '/notifications/read', {ids}); }
  sentNotifications() { return this.request<{id:number; title:string; audience_label:string|null; created_at:string; message:string; recipients:number; reads:number}[]>('GET','/notifications/sent'); }
  deleteNotification(id:number) { return this.request('DELETE','/notifications/'+id); }
  notificationGroups() { return this.request<string[]>('GET', '/notifications/groups'); }
  sendNotification(message: string, group: string | null, userId: number | null, title: string) {
    return this.request<{ recipients: number }>('POST', '/notifications', {message, group, userId, title});
  }
  compareTask(text: string, today: string, mode: AiMode, question?: string, answer?: string) {
    return this.request<AiResult[]>('POST', '/ai/task-draft', {text, today, mode, question, answer});
  }
  report(start:string,end:string,zone:string,userId:number) {
    const params = new URLSearchParams({start,end,zone,userId:String(userId)});
    return this.request<TaskReport>('GET','/reports?' + params);
  }
  weeklyUpdate(start:string,end:string,zone:string) {
    return this.request<{name:string; update?:string; error?:string}[]>('POST','/ai/weekly-update',{start,end,zone});
  }
  history(id:number) { return this.request<Activity[]>('GET','/tasks/'+id+'/history'); }
  aiInfo() { return this.request<AiInfo>('GET', '/ai/features'); }
  aiRun(feature: string, provider: Provider, input: Record<string, unknown> = {}) {
    return this.request<AiResponse>('POST', '/ai/' + feature, {...input, provider});
  }
  aiStats() { return this.request<AiStat[]>('GET', '/ai/stats'); }
  prioritizeTasks(provider: Provider) { return this.request<AiPrioritizerResponse>('POST', '/ai/smart-prioritizer', {provider}); }
  setTaskPriority(id: number, priority: Task['priority']) { return this.patchTask(id, {priority}); }
  patchTask(id: number, fields: Partial<Draft> & {estimated_minutes?: number}) {
    return this.request('PATCH', '/tasks/' + id, fields);
  }
  myTasks() { return this.request<Task[]>('GET', '/tasks'); }
  tasksInRange(from: string, to: string) {
    return this.request<Task[]>('GET', '/tasks?' + new URLSearchParams({from, to}), undefined, 15_000);
  }
  allTasks() { return this.request<Task[]>('GET', '/admin/tasks'); }
  users() { return this.request<User[]>('GET', '/admin/users'); }
  saveTask(draft: Draft, id?: number) {
    return id === undefined ? this.request('POST', '/tasks', draft)
      : this.request('PUT', '/tasks/' + id, draft);
  }
  deleteTask(id: number) { return this.request('DELETE', '/tasks/' + id); }
  setTaskStatus(id: number, status: Task['status']) { return this.request('PATCH', '/tasks/' + id, {status}); }
  moveTask(id: number, due_date: string) {
    return this.request('PATCH', '/tasks/' + id, {due_date});
  }
  renameUser(id: number, name: string) { return this.request('PATCH', '/admin/users/' + id, {name}); }
  setPrivileges(id: number, role: User['role'], permissions: Permission[]) {
    return this.request('PATCH', '/admin/users/' + id, {role, permissions});
  }
  setUserActive(id: number, active: boolean) {
    return this.request('PATCH', '/admin/users/' + id, {is_active: active});
  }
}
