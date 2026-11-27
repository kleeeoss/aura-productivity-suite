import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import Tasks from '../views/Tasks';
import TaskDetailsPanel from '../components/TaskDetailsPanel';
import { useTaskStore } from '../store/useTaskStore';
import { ToastProvider } from '../contexts/ToastContext';

describe('Task Completion & TaskDetailsPanel Overlap Bug Resolution', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    useTaskStore.setState({
      tasks: [
        {
          id: 'task-done-1',
          title: 'prod pipeline - phase 1',
          description: '',
          status: 'done',
          priority: 'medium',
          projectId: null,
          category: 'General',
          dueDate: null,
          estimatedDuration: null,
          tags: [],
          notes: '',
          subtasks: [
            { id: 'sub-1', title: 'api pipeline access rules', completed: true },
            { id: 'sub-2', title: 'api pipeline groups', completed: true },
            { id: 'sub-3', title: 'api pipeline cardholder', completed: true },
            { id: 'sub-4', title: 'api pipeline credential', completed: true },
            { id: 'sub-5', title: 'api pipeline access assignments', completed: true },
            { id: 'sub-6', title: 'prod pipeline phase 2 & 3 identity map sql changes comparisions', completed: false },
            { id: 'sub-7', title: 'prod pipeline 2 & 3 identity insertion', completed: false },
            { id: 'sub-8', title: 'prod pipeline access level sql changes types, area types, agent id etc', completed: false },
          ],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          deletedAt: null,
        },
      ],
      projects: [],
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('renders TaskDetailsPanel with solid opaque background, backdrop blur, and elevated z-index', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <TaskDetailsPanel taskId="task-done-1" onClose={() => {}} />
        </ToastProvider>
      );
    });

    const panel = container.querySelector('.task-details-panel') as HTMLElement;
    expect(panel).not.toBeNull();
    // Verify background uses --drawer-bg with opaque fallback
    expect(panel.style.background).toContain('--drawer-bg');
    expect(panel.style.backdropFilter).toContain('blur');
    expect(panel.style.zIndex).toBe('50');
    expect(panel.style.position).toBe('fixed');
    expect(panel.style.right).toBe('0px');
    expect(panel.style.width).toBe('400px');

    // Verify subtasks are rendered inside panel
    expect(panel.textContent).toContain('api pipeline access rules');
    expect(panel.textContent).toContain('prod pipeline 2 & 3 identity insertion');
  });

  it('contains kanban column task list within independent vertical scroll container', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Tasks />
        </ToastProvider>
      );
    });

    // Check each column scroll container has overflowY: auto
    const columnScrolls = container.querySelectorAll('.task-column-scroll');
    expect(columnScrolls.length).toBe(3); // To Do, In Progress, Done

    columnScrolls.forEach((col) => {
      const el = col as HTMLElement;
      expect(el.style.overflowY).toBe('auto');
    });
  });

  it('accommodates side panel layout without clipping kanban columns or + Add Task button', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Tasks />
        </ToastProvider>
      );
    });

    const tasksContainer = container.querySelector('.tasks-view-container') as HTMLElement;
    expect(tasksContainer).not.toBeNull();
    // Initially closed: marginRight is 0px
    expect(tasksContainer.style.marginRight).toBe('0px');

    // Clicking a task opens details panel
    const taskCard = container.querySelector('span[style*="line-through"]') as HTMLElement;
    expect(taskCard).not.toBeNull();

    await act(async () => {
      taskCard.click();
    });

    // When panel is opened, container adds 410px right margin so columns and Add Task button do not collide
    expect(tasksContainer.style.marginRight).toBe('410px');
    expect(tasksContainer.classList.contains('details-open')).toBe(true);
  });

  it('renders a backdrop overlay and closes panel when Escape is pressed', async () => {
    let closed = false;
    await act(async () => {
      root.render(
        <ToastProvider>
          <TaskDetailsPanel taskId="task-done-1" onClose={() => { closed = true; }} />
        </ToastProvider>
      );
    });

    const backdrop = container.querySelector('.task-details-backdrop') as HTMLElement;
    expect(backdrop).not.toBeNull();
    expect(backdrop.style.position).toBe('fixed');
    expect(backdrop.style.zIndex).toBe('49');

    // Press Escape
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    expect(closed).toBe(true);
  });

  it('ensures subtasks have word-break and non-shrinking controls to prevent horizontal blowout', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <TaskDetailsPanel taskId="task-done-1" onClose={() => {}} />
        </ToastProvider>
      );
    });

    const panel = container.querySelector('.task-details-panel') as HTMLElement;
    const innerContainer = panel.querySelector('div') as HTMLElement;
    expect(innerContainer.style.minHeight).toBe('100%');

    const subtaskTitles = panel.querySelectorAll('span[style*="word-break"]');
    expect(subtaskTitles.length).toBeGreaterThan(0);
  });

  it('handles null taskId gracefully without exceptions', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <TaskDetailsPanel taskId={null} onClose={() => {}} />
        </ToastProvider>
      );
    });

    const panel = container.querySelector('.task-details-panel');
    expect(panel).toBeNull();
  });
});
