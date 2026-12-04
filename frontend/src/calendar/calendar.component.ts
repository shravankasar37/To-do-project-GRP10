import { Component, EventEmitter, inject, Output } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Api, Task } from '../../services/api';

function dateKey(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-');
}

interface Day { date: string; number: number; tasks: Task[] }

// Remembers the month on screen, so the calendar returns to it after Save or Cancel.
let lastMonth = new Date();

@Component({
  selector: 'app-calendar', standalone: true, templateUrl: './calendar.component.html',
  styleUrl: './calendar.component.css'
})
export class CalendarComponent {
  private api = inject(Api);
  private requestId = 0;
  private month = lastMonth;
  readonly weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  weeks: (Day | null)[][] = [];
  monthLabel = '';
  today = '';
  loading = false;
  failed = false;
  empty = false;
  dragged?: Task;
  readonly maxPerDay = 3;  // a busy day shows 3 tasks, then "+ N more"
  expanded?: string;       // the date whose full list is open
  visibleTasks(day: Day) {
    return this.expanded === day.date ? day.tasks : day.tasks.slice(0, this.maxPerDay);
  }
  @Output() dateClick = new EventEmitter<string>();
  @Output() taskClick = new EventEmitter<Task>();
  @Output() taskDrop = new EventEmitter<{task: Task; newDate: string}>();
  @Output() sessionExpired = new EventEmitter<void>();

  ngOnInit() { void this.refresh(); }
  ngOnDestroy() { this.requestId++; }
  move(offset: number) {
    this.month = lastMonth =
      new Date(this.month.getFullYear(), this.month.getMonth() + offset, 1);
    void this.refresh();
  }
  goToday() { this.month = lastMonth = new Date(); void this.refresh(); }
  startDrag(event: DragEvent, task: Task) {
    if (!this.taskDrop.observed || !event.dataTransfer) return;
    event.dataTransfer.setData('text/plain', String(task.id));
    event.dataTransfer.effectAllowed = 'move';
    this.dragged = task;
  }
  dropOn(event: DragEvent, date: string) {
    event.preventDefault();
    if (this.dragged && this.dragged.due_date !== date) this.taskDrop.emit({task: this.dragged, newDate: date});
    this.dragged = undefined;
  }
  async refresh() {
    const id = ++this.requestId;
    const year = this.month.getFullYear(), month = this.month.getMonth();
    const first = new Date(year, month, 1), last = new Date(year, month + 1, 0);
    this.monthLabel = first.toLocaleDateString('en', {month: 'long', year: 'numeric'});
    this.today = dateKey(new Date());
    const days = Array.from({length: last.getDate()}, (_, index): Day => ({
      number: index + 1, date: dateKey(new Date(year, month, index + 1)), tasks: []
    }));
    const slots: (Day | null)[] = [...Array(first.getDay()).fill(null), ...days];
    while (slots.length % 7) slots.push(null);
    this.weeks = [];
    for (let i = 0; i < slots.length; i += 7) this.weeks.push(slots.slice(i, i + 7));
    this.loading = true; this.failed = false; this.empty = false;
    try {
      const tasks = await this.api.tasksInRange(days[0].date, days[days.length - 1].date);
      if (id !== this.requestId) return;
      const byDate = new Map(days.map(day => [day.date, day]));
      for (const task of tasks) if (task.due_date) byDate.get(task.due_date)?.tasks.push(task);
      this.empty = days.every(day => !day.tasks.length);
    } catch (err) {
      if (id !== this.requestId) return;
      if (err instanceof HttpErrorResponse && err.status === 401) this.sessionExpired.emit();
      else this.failed = true;
    } finally { if (id === this.requestId) this.loading = false; }
  }
}
