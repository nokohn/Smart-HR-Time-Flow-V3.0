import { describe, expect, it } from 'vitest';
import {
  addCalendarDaysIso,
  classifyResolutionDeadline,
  computeResolutionSummary,
  endOfMonthIso,
  filterAndSortResolutions,
  groupResolutionsByOwner
} from '../../src/utils/lhseResolutions';
import type { LhseMeetingResolutionRecord } from '../../src/types/enterprise';

function makeRes(overrides: Partial<LhseMeetingResolutionRecord>): LhseMeetingResolutionRecord {
  return {
    id: 'res-1',
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    resolutionCode: 'RES-26-001',
    resolutionNumber: '001/ລຮລ.2026',
    meetingId: 'mtg-1',
    meetingTitle: 'Board Meeting I',
    subject: 'Approve annual dividend distribution',
    decisionText: 'Finance department shall submit final schedule.',
    responsiblePersonName: 'Somchai Vong',
    responsibleEmployeeId: 'emp-1',
    targetDeadline: '2026-05-15',
    priority: 'HIGH',
    status: 'OPEN',
    createdAt: '2026-05-01T08:00:00.000Z',
    createdBy: 'uid-admin',
    version: 1,
    ...overrides
  };
}

describe('LHSE Resolution Tracker utilities', () => {
  const TODAY = '2026-05-10';

  it('classifies overdue, due today, due soon, on track, deferred, and completed deadlines accurately', () => {
    const overdue = classifyResolutionDeadline(
      makeRes({ targetDeadline: '2026-05-06', status: 'IN_PROGRESS' }),
      TODAY
    );
    expect(overdue.state).toBe('OVERDUE');
    expect(overdue.isOverdue).toBe(true);
    expect(overdue.daysDelta).toBe(-4);

    const dueToday = classifyResolutionDeadline(
      makeRes({ targetDeadline: '2026-05-10', status: 'OPEN' }),
      TODAY
    );
    expect(dueToday.state).toBe('DUE_SOON');
    expect(dueToday.isDueSoon).toBe(true);
    expect(dueToday.daysDelta).toBe(0);

    const dueSoon = classifyResolutionDeadline(
      makeRes({ targetDeadline: '2026-05-17', status: 'OPEN' }),
      TODAY
    );
    expect(dueSoon.state).toBe('DUE_SOON');
    expect(dueSoon.daysDelta).toBe(7);

    const onTrack = classifyResolutionDeadline(
      makeRes({ targetDeadline: '2026-05-25', status: 'OPEN' }),
      TODAY
    );
    expect(onTrack.state).toBe('ON_TRACK');
    expect(onTrack.daysDelta).toBe(15);

    const doneOnTime = classifyResolutionDeadline(
      makeRes({ targetDeadline: '2026-05-10', status: 'IMPLEMENTED', completedDate: '2026-05-09' }),
      TODAY
    );
    expect(doneOnTime.state).toBe('COMPLETED_ON_TIME');

    const doneLate = classifyResolutionDeadline(
      makeRes({ targetDeadline: '2026-05-05', status: 'IMPLEMENTED', completedDate: '2026-05-08' }),
      TODAY
    );
    expect(doneLate.state).toBe('COMPLETED_LATE');
    expect(doneLate.daysDelta).toBe(-3);

    const deferred = classifyResolutionDeadline(
      makeRes({ targetDeadline: '2026-05-01', status: 'DEFERRED' }),
      TODAY
    );
    expect(deferred.state).toBe('DEFERRED');
    expect(deferred.isOverdue).toBe(false);
  });

  it('computes summary counts and on-time completion percentage', () => {
    const items = [
      makeRes({ id: '1', status: 'OPEN', priority: 'URGENT', targetDeadline: '2026-05-05' }), // overdue + urgent
      makeRes({ id: '2', status: 'IN_PROGRESS', priority: 'HIGH', targetDeadline: '2026-05-12' }), // due soon
      makeRes({ id: '3', status: 'IMPLEMENTED', targetDeadline: '2026-05-10', completedDate: '2026-05-08' }), // on time
      makeRes({ id: '4', status: 'IMPLEMENTED', targetDeadline: '2026-05-02', completedDate: '2026-05-06' }), // late
      makeRes({ id: '5', status: 'DEFERRED', targetDeadline: '2026-05-01' })
    ];

    const summary = computeResolutionSummary(items, TODAY);
    expect(summary.total).toBe(5);
    expect(summary.active).toBe(2);
    expect(summary.overdue).toBe(1);
    expect(summary.dueSoon).toBe(1);
    expect(summary.urgentOpen).toBe(1);
    expect(summary.implemented).toBe(2);
    expect(summary.completedOnTime).toBe(1);
    expect(summary.onTimeRatePct).toBe(50);
    expect(summary.implementationRatePct).toBe(40);
  });

  it('filters by session, deadline state, assigned-to-me, and sorts overdue items first', () => {
    const items = [
      makeRes({ id: 'a', meetingId: 'mtg-1', responsibleEmployeeId: 'emp-1', targetDeadline: '2026-05-20', status: 'OPEN' }),
      makeRes({ id: 'b', meetingId: 'mtg-1', responsibleEmployeeId: 'emp-2', responsiblePersonName: 'Khamla', targetDeadline: '2026-05-02', status: 'IN_PROGRESS', priority: 'URGENT' }),
      makeRes({ id: 'c', meetingId: 'mtg-2', responsibleEmployeeId: 'emp-1', targetDeadline: '2026-05-04', status: 'IMPLEMENTED', completedDate: '2026-05-03' })
    ];

    const sorted = filterAndSortResolutions(items, {
      sortKey: 'OVERDUE_FIRST',
      todayIso: TODAY
    });
    expect(sorted.map((r) => r.id)).toEqual(['b', 'a', 'c']);

    const sessionFiltered = filterAndSortResolutions(items, {
      sessionId: 'mtg-1',
      deadlineFilter: 'OVERDUE',
      todayIso: TODAY
    });
    expect(sessionFiltered.map((r) => r.id)).toEqual(['b']);

    const mine = filterAndSortResolutions(items, {
      deadlineFilter: 'MINE',
      currentEmployeeId: 'emp-1',
      todayIso: TODAY
    });
    expect(mine.map((r) => r.id)).toEqual(['a', 'c']);
  });

  it('groups resolutions by owner sorted by highest overdue count and computes calendar helpers', () => {
    const items = [
      makeRes({ id: '1', responsibleEmployeeId: 'emp-1', responsiblePersonName: 'Alice', targetDeadline: '2026-05-20', status: 'OPEN' }),
      makeRes({ id: '2', responsibleEmployeeId: 'emp-2', responsiblePersonName: 'Bob', targetDeadline: '2026-05-01', status: 'IN_PROGRESS' }),
      makeRes({ id: '3', responsibleEmployeeId: 'emp-2', responsiblePersonName: 'Bob', targetDeadline: '2026-05-12', status: 'OPEN' })
    ];

    const groups = groupResolutionsByOwner(items, TODAY);
    expect(groups).toHaveLength(2);
    expect(groups[0].ownerName).toBe('Bob');
    expect(groups[0].overdue).toBe(1);
    expect(groups[0].active).toBe(2);
    expect(groups[0].nearestDeadline).toBe('2026-05-01');

    expect(addCalendarDaysIso('2026-05-10', 14)).toBe('2026-05-24');
    expect(endOfMonthIso('2026-02-10')).toBe('2026-02-28');
    expect(endOfMonthIso('2026-05-10')).toBe('2026-05-31');
  });
});
