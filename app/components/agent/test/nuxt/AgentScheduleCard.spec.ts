import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { mountSuspended } from '@nuxt/test-utils/runtime';
import AgentScheduleCard from '../../AgentScheduleCard.vue';
import type { AgentScheduleItem } from '~~/shared/types';

const NuxtLinkStub = defineComponent({
  inheritAttrs: false,
  template: '<a v-bind="$attrs"><slot /></a>',
});

const stubs = {
  NuxtLink: NuxtLinkStub,
} as const;

const makeItem = (overrides: Partial<AgentScheduleItem> = {}): AgentScheduleItem => ({
  date: { iso: '2024-10-12', datetime: '10月12日', backgroundColor: '', description: '' },
  dayShifts: [{ name: '泠泠', textColor: '' }],
  nightShifts: [],
  ...overrides,
});

describe('AgentScheduleCard', () => {
  beforeEach(() => {
    // 絕對時刻（台北正午）；本地建構式會跟著 runner 時區漂移，見 app/utils/date.ts
    vi.setSystemTime(new Date('2024-10-12T12:00:00+08:00'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('當天日期應渲染 TODAY 標籤並標記 data-today=true', async () => {
    const wrapper = await mountSuspended(AgentScheduleCard, {
      props: { schedule: makeItem() },
      global: { stubs },
    });

    expect(wrapper.get('[data-testid="agent-schedule-row"]').attributes('data-today')).toBe(
      'true'
    );
    expect(wrapper.find('[data-testid="agent-schedule-today"]').exists()).toBe(true);
  });

  it('非今日不渲染 TODAY 標籤', async () => {
    const wrapper = await mountSuspended(AgentScheduleCard, {
      props: {
        schedule: makeItem({
          date: { iso: '2024-11-15', datetime: '11月15日', backgroundColor: '', description: '' },
        }),
      },
      global: { stubs },
    });

    expect(wrapper.get('[data-testid="agent-schedule-row"]').attributes('data-today')).toBe(
      'false'
    );
    expect(wrapper.find('[data-testid="agent-schedule-today"]').exists()).toBe(false);
  });

  it('有早班時渲染早班 badge,有晚班時渲染晚班 badge', async () => {
    const wrapper = await mountSuspended(AgentScheduleCard, {
      props: {
        schedule: makeItem({
          dayShifts: [{ name: '泠泠', textColor: '' }],
          nightShifts: [{ name: '泠泠', textColor: '' }],
        }),
      },
      global: { stubs },
    });

    expect(wrapper.find('[data-testid="agent-schedule-badge-day"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="agent-schedule-badge-night"]').exists()).toBe(true);
  });

  it('僅有晚班時不渲染早班 badge', async () => {
    const wrapper = await mountSuspended(AgentScheduleCard, {
      props: {
        schedule: makeItem({
          dayShifts: [],
          nightShifts: [{ name: '泠泠', textColor: '' }],
        }),
      },
      global: { stubs },
    });

    expect(wrapper.find('[data-testid="agent-schedule-badge-day"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="agent-schedule-badge-night"]').exists()).toBe(true);
  });

  it('「當日全體」連結指向 /shifts?date=...', async () => {
    const wrapper = await mountSuspended(AgentScheduleCard, {
      props: {
        schedule: makeItem({
          date: { iso: '2024-11-20', datetime: '11月20日', backgroundColor: '', description: '' },
        }),
      },
      global: { stubs },
    });

    expect(wrapper.get('[data-testid="agent-schedule-link"]').attributes('to')).toBe(
      '/shifts?date=2024-11-20'
    );
  });

  // per-shift 渲染：每筆班次需獨立還原時段、顏色與代班 / 換班語意,
  // 不能用單一 boolean(hasDayShift / hasNightShift) 摺疊掉這些資訊。
  describe('per-shift 語意', () => {
    it('早班 badge 顯示固定時段 13:30 ~ 17:30', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [{ name: '泠泠', textColor: '' }],
            nightShifts: [],
          }),
        },
        global: { stubs },
      });

      expect(wrapper.get('[data-testid="agent-schedule-badge-day"]').text()).toContain(
        '13:30 ~ 17:30'
      );
    });

    it('綠晚班 (#93c47d) 還原時段 15:00 ~ 19:30 並套色', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [],
            nightShifts: [{ name: '泠泠', textColor: '#93c47d' }],
          }),
        },
        global: { stubs },
      });

      const badge = wrapper.get('[data-testid="agent-schedule-badge-night"]');
      expect(badge.text()).toContain('15:00 ~ 19:30');
      expect(badge.attributes('style')).toContain('#93c47d');
    });

    it('相近綠晚班 (#70ad47,色卡填錯) 仍還原 15:00 ~ 19:30 並套 canonical 綠', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [],
            nightShifts: [{ name: '泠泠', textColor: '#70ad47' }],
          }),
        },
        global: { stubs },
      });

      const badge = wrapper.get('[data-testid="agent-schedule-badge-night"]');
      expect(badge.text()).toContain('15:00 ~ 19:30');
      expect(badge.attributes('style')).toContain('#93c47d');
    });

    it('橘晚班 (#ff9900) 還原時段 16:00 ~ 21:30 並套色', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [],
            nightShifts: [{ name: '泠泠', textColor: '#ff9900' }],
          }),
        },
        global: { stubs },
      });

      const badge = wrapper.get('[data-testid="agent-schedule-badge-night"]');
      expect(badge.text()).toContain('16:00 ~ 21:30');
      expect(badge.attributes('style')).toContain('#ff9900');
    });

    it('預設晚班 (textColor 為空) 顯示 17:30 ~ 21:30 且不套色', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [],
            nightShifts: [{ name: '泠泠', textColor: '' }],
          }),
        },
        global: { stubs },
      });

      const badge = wrapper.get('[data-testid="agent-schedule-badge-night"]');
      expect(badge.text()).toContain('17:30 ~ 21:30');
      // iconColor 為空字串時不應 inline style 注入 color
      expect(badge.attributes('style') ?? '').not.toContain('#');
    });

    it('代班 (#ff0000) 顯示「代班」標記與原班探員', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [{ name: '小楓(泠泠)', textColor: '#ff0000' }],
            nightShifts: [],
          }),
        },
        global: { stubs },
      });

      const tag = wrapper.get('[data-testid="agent-schedule-substitute"]');
      expect(tag.attributes('data-substitute-type')).toBe('substitute');
      expect(tag.text()).toContain('代班');
      expect(tag.text()).toContain('(原: 泠泠)');
    });

    it('換班 (#1155cc) 顯示「換班」標記', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [],
            nightShifts: [{ name: '小楓(Iroha)', textColor: '#1155cc' }],
          }),
        },
        global: { stubs },
      });

      const tag = wrapper.get('[data-testid="agent-schedule-substitute"]');
      expect(tag.attributes('data-substitute-type')).toBe('exchange');
      expect(tag.text()).toContain('換班');
      expect(tag.text()).toContain('(原: Iroha)');
    });

    // 括號有兩種語意：`和実(亞米)` 是原班探員，`亞米(~18:00)` 是時段註記。
    // 一律當原班探員處理時，紅字的時段註記會被渲染成「代班（原: ~18:00）」。
    it('時段註記不應被當成原班探員', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [{ name: '亞米(~18:00)', textColor: '#ff0000' }],
            nightShifts: [],
          }),
        },
        global: { stubs },
      });

      const tag = wrapper.get('[data-testid="agent-schedule-substitute"]');
      expect(tag.text()).toContain('代班');
      expect(tag.text()).not.toContain('原:');
    });

    // 括號內是認不出來的手填變體（多一個「代」字、或已卒業而不在 AGENTS 的名字）
    // 時仍要原樣印出來。badge 已由 textColor 判定代班，把括號裡寫的字丟掉只會讓
    // 使用者少一條線索。
    it('括號內容認不出探員時仍原樣顯示', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [{ name: '小楓(泠泠代)', textColor: '#ff0000' }],
            nightShifts: [],
          }),
        },
        global: { stubs },
      });

      const tag = wrapper.get('[data-testid="agent-schedule-substitute"]');
      expect(tag.text()).toContain('代班');
      expect(tag.text()).toContain('(原: 泠泠代)');
    });

    it('一般班次不渲染代班 / 換班標記', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [{ name: '泠泠', textColor: '' }],
            nightShifts: [{ name: '泠泠', textColor: '#93c47d' }],
          }),
        },
        global: { stubs },
      });

      expect(wrapper.find('[data-testid="agent-schedule-substitute"]').exists()).toBe(false);
    });
  });

  // 灰字＝今日不出勤（個人頁 bug 修正）：班表頁灰字探員 chip 對應「當天臨時
  // 不出勤」，個人頁原本完全沒有視覺差異，導致使用者誤以為當天會出勤。
  describe('今日不出勤（灰字）渲染', () => {
    it('早班灰字應改用 shift-icon-leave 並渲染「今日不出勤」標記', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [{ name: '千熊', textColor: '#cccccc' }],
            nightShifts: [],
          }),
        },
        global: { stubs },
      });

      const badge = wrapper.get('[data-testid="agent-schedule-badge-day"]');
      expect(badge.attributes('data-leave')).toBe('true');
      expect(badge.classes()).toContain('shift-icon-leave');
      expect(badge.classes()).not.toContain('shift-icon-day');

      const leave = wrapper.get('[data-testid="agent-schedule-leave-day"]');
      expect(leave.text()).toContain('今日不出勤');
    });

    it('晚班灰字 badge 不應套用時段色（iconColor 退回）', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [],
            nightShifts: [{ name: '千熊', textColor: '#999999' }],
          }),
        },
        global: { stubs },
      });

      const badge = wrapper.get('[data-testid="agent-schedule-badge-night"]');
      expect(badge.attributes('data-leave')).toBe('true');
      expect(badge.classes()).toContain('shift-icon-leave');
      // 灰字 badge 不應 inline 注入 color（避免被誤套成綠/橘）
      expect(badge.attributes('style') ?? '').not.toContain('#');
      expect(wrapper.find('[data-testid="agent-schedule-leave-night"]').exists()).toBe(true);
    });

    it('一般班次不渲染「今日不出勤」標記，data-leave=false', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [{ name: '泠泠', textColor: '' }],
            nightShifts: [],
          }),
        },
        global: { stubs },
      });

      const badge = wrapper.get('[data-testid="agent-schedule-badge-day"]');
      expect(badge.attributes('data-leave')).toBe('false');
      expect(badge.classes()).toContain('shift-icon-day');
      expect(wrapper.find('[data-testid="agent-schedule-leave-day"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="agent-schedule-leave-night"]').exists()).toBe(false);
    });

    // 早晚班的「今日不出勤」標記需以 -day / -night 拆 testid,
    // 否則同日雙灰字時 `wrapper.get(...)` 會拋「found multiple」。
    it('同日早晚班皆為灰字時,可分別以 -day / -night 取得兩個「今日不出勤」標記', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: {
          schedule: makeItem({
            dayShifts: [{ name: '千熊', textColor: '#cccccc' }],
            nightShifts: [{ name: '千熊', textColor: '#999999' }],
          }),
        },
        global: { stubs },
      });

      const leaveDay = wrapper.get('[data-testid="agent-schedule-leave-day"]');
      const leaveNight = wrapper.get('[data-testid="agent-schedule-leave-night"]');
      expect(leaveDay.text()).toContain('今日不出勤');
      expect(leaveNight.text()).toContain('今日不出勤');
    });
  });

  // 系統時間是 2024-10-12（見最上面的 beforeEach）
  describe('上一次出勤（isLast）', () => {
    const itemAt = (iso: string, datetime: string): AgentScheduleItem =>
      makeItem({ date: { iso, datetime, backgroundColor: '', description: '' } });

    it('顯示「上次出勤」標記並標 data-last=true', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: { schedule: itemAt('2024-10-05', '10月5日'), isLast: true },
        global: { stubs },
      });

      expect(wrapper.get('[data-testid="agent-schedule-row"]').attributes('data-last')).toBe(
        'true'
      );
      expect(wrapper.get('[data-testid="agent-schedule-last"]').text()).toContain('上次出勤');
    });

    it('一般列不顯示標記，data-last=false', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: { schedule: itemAt('2024-10-15', '10月15日') },
        global: { stubs },
      });

      expect(wrapper.get('[data-testid="agent-schedule-row"]').attributes('data-last')).toBe(
        'false'
      );
      expect(wrapper.find('[data-testid="agent-schedule-last"]').exists()).toBe(false);
    });

    // /shifts 只列今天之後的日子，過去的日期連過去找不到那一天
    it('不渲染「當日全體」連結', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: { schedule: itemAt('2024-10-05', '10月5日'), isLast: true },
        global: { stubs },
      });

      expect(wrapper.find('[data-testid="agent-schedule-link"]').exists()).toBe(false);
    });

    it('一般列保留「當日全體」連結', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: { schedule: itemAt('2024-10-15', '10月15日') },
        global: { stubs },
      });

      expect(wrapper.find('[data-testid="agent-schedule-link"]').exists()).toBe(true);
    });

    // 日期標籤不帶年份。上一次出勤可能是很久以前（卒業的探員尤其如此），
    // 去年的「12月20日」不補年份的話，讀起來像是上個月
    it('日期不在今年時補上年份', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: { schedule: itemAt('2023-12-20', '12月20日'), isLast: true },
        global: { stubs },
      });

      expect(wrapper.get('[data-testid="agent-schedule-date"]').text()).toBe('2023年12月20日');
    });

    it('日期在今年時不補年份', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: { schedule: itemAt('2024-10-05', '10月5日'), isLast: true },
        global: { stubs },
      });

      expect(wrapper.get('[data-testid="agent-schedule-date"]').text()).toBe('10月5日');
    });

    // 近期排班跨到明年一月時，從上下文就看得出是明年，維持原本的寫法
    it('一般列跨年也不補年份', async () => {
      const wrapper = await mountSuspended(AgentScheduleCard, {
        props: { schedule: itemAt('2025-01-05', '1月5日') },
        global: { stubs },
      });

      expect(wrapper.get('[data-testid="agent-schedule-date"]').text()).toBe('1月5日');
    });
  });
});
