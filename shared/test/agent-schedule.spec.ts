import { describe, expect, it } from 'vitest';
import type { AgentScheduleItem, ShiftSchedule } from '../types';
import { keepWorkedShifts, pickAgentShifts, resolveAgentId } from '../utils/agent-schedule';
import { isoToDateLabel } from '../utils/date';

/** 班表上「原本有排、當天臨時不出勤」的灰字 */
const LEAVE_GRAY = '#999999';
/** 代班的紅字 */
const SUBSTITUTE_RED = '#ff0000';

const cell = (name: string, textColor = ''): { name: string; textColor: string } => ({
  name,
  textColor,
});

const scheduleAt = (
  iso: string,
  day: ShiftSchedule['day'] = [],
  night: ShiftSchedule['night'] = [],
): ShiftSchedule => ({
  date: { iso, datetime: isoToDateLabel(iso), backgroundColor: '', description: '' },
  day,
  night,
});

describe('resolveAgentId', () => {
  it('以名字找到探員 id', () => {
    expect(resolveAgentId('泠泠')).toBe('rin');
  });

  it('正職探員的 emoji 寫法也認得', () => {
    expect(resolveAgentId('🐷')).toBe('rin');
  });

  it('帶括號時取括號前的當班者', () => {
    expect(resolveAgentId('小楓(泠泠)')).toBe('mepuru');
  });

  it('名稱別名也認得', () => {
    expect(resolveAgentId('いろは')).toBe('iroha');
  });

  it('英文名字不分大小寫', () => {
    expect(resolveAgentId('luna')).toBe('luna');
    expect(resolveAgentId('LUNA')).toBe('luna');
  });

  it('認不出來的名字回傳 null', () => {
    expect(resolveAgentId('不存在的人')).toBeNull();
  });
});

describe('pickAgentShifts', () => {
  it('只留下這位探員自己的早班與晚班', () => {
    const schedule = scheduleAt(
      '2026-07-20',
      [cell('泠泠'), cell('景子')],
      [cell('Luna'), cell('泠泠')],
    );

    expect(pickAgentShifts(schedule, 'rin')).toEqual({
      date: schedule.date,
      dayShifts: [cell('泠泠')],
      nightShifts: [cell('泠泠')],
    });
  });

  it('當天沒有這位探員的班時回傳 null', () => {
    const schedule = scheduleAt('2026-07-20', [cell('景子')], [cell('Luna')]);

    expect(pickAgentShifts(schedule, 'rin')).toBeNull();
  });

  it('兩班都沒人的日子（店休）回傳 null', () => {
    expect(pickAgentShifts(scheduleAt('2026-07-20'), 'rin')).toBeNull();
  });

  // 代班的格子寫成「當班者(原班者)」：班是當班者上的，被代的人那天沒有上班
  it('代班算在當班者身上，不算在被代的人身上', () => {
    const schedule = scheduleAt('2026-07-20', [], [cell('小楓(泠泠)', SUBSTITUTE_RED)]);

    expect(pickAgentShifts(schedule, 'mepuru')?.nightShifts).toEqual([
      cell('小楓(泠泠)', SUBSTITUTE_RED),
    ]);
    expect(pickAgentShifts(schedule, 'rin')).toBeNull();
  });

  // 個人頁的近期排班要把灰字畫成「今日不出勤」，所以這一層不能先濾掉
  it('灰字的班次原樣留著', () => {
    const schedule = scheduleAt('2026-07-20', [cell('泠泠', LEAVE_GRAY)]);

    expect(pickAgentShifts(schedule, 'rin')?.dayShifts).toEqual([cell('泠泠', LEAVE_GRAY)]);
  });
});

describe('keepWorkedShifts', () => {
  const itemAt = (
    dayShifts: AgentScheduleItem['dayShifts'],
    nightShifts: AgentScheduleItem['nightShifts'],
  ): AgentScheduleItem => ({
    date: scheduleAt('2026-07-20').date,
    dayShifts,
    nightShifts,
  });

  it('沒有灰字時內容不變', () => {
    const item = itemAt([cell('泠泠')], [cell('泠泠')]);

    expect(keepWorkedShifts(item)).toEqual(item);
  });

  it('灰字（當天不出勤）的班次被拿掉', () => {
    const item = itemAt([cell('泠泠')], [cell('泠泠', LEAVE_GRAY)]);

    expect(keepWorkedShifts(item)).toEqual(itemAt([cell('泠泠')], []));
  });

  it('整天都是灰字時回傳 null', () => {
    const item = itemAt([cell('泠泠', LEAVE_GRAY)], [cell('泠泠', LEAVE_GRAY)]);

    expect(keepWorkedShifts(item)).toBeNull();
  });

  it('代班、換班等彩色字仍算出勤', () => {
    const item = itemAt([], [cell('小楓(泠泠)', SUBSTITUTE_RED)]);

    expect(keepWorkedShifts(item)).toEqual(item);
  });

  it('不改動傳進來的物件', () => {
    const item = itemAt([cell('泠泠', LEAVE_GRAY)], [cell('泠泠')]);

    keepWorkedShifts(item);

    expect(item.dayShifts).toEqual([cell('泠泠', LEAVE_GRAY)]);
  });
});
