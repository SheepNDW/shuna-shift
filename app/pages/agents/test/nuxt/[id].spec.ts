import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import type { VueWrapper } from '@vue/test-utils';
import AgentDetailPage from '~/pages/agents/[id].vue';
import { AGENTS } from '~~/shared/constant';
import type { Agent, AgentScheduleItem } from '~~/shared/types';
import { isoToDateLabel } from '~~/shared/utils/date';

/**
 * 這頁是 SSR，且「無排班」與「班表沒拿到」原本渲染成同一個空狀態 —— Sheets 掛掉時
 * 首屏 HTML 會直接宣告這位探員沒班並被爬蟲收走。三個狀態各釘一條。
 */
const { useRouteMock, useAgentMock, useStatisticsMock } = vi.hoisted(() => ({
  useRouteMock: vi.fn(),
  useAgentMock: vi.fn(),
  useStatisticsMock: vi.fn(),
}));
mockNuxtImport('useRoute', () => useRouteMock);
mockNuxtImport('useAgent', () => useAgentMock);
mockNuxtImport('useStatistics', () => useStatisticsMock);

function agentNamed(name: string): Agent {
  const agent = AGENTS.get(name);
  if (!agent) throw new Error(`AGENTS 裡沒有「${name}」，這支測試的前提不成立`);
  return agent;
}

/** 現役探員，大部分案例用她 */
const rin = agentNamed('泠泠');
/** 已卒業的探員 */
const graduated = agentNamed('明里');

/** 測試裡的「今天」。這頁會把班次分成今天以前／以後，所以時間要固定 */
const TODAY = '2024-10-30';

const itemAt = (iso: string): AgentScheduleItem => ({
  date: { iso, datetime: isoToDateLabel(iso), backgroundColor: '', description: '' },
  dayShifts: [{ name: '泠泠', textColor: '' }],
  nightShifts: [],
});

interface PageStub {
  /** 這一頁是哪位探員 */
  agent?: Agent;
  /** 當期班表裡這位探員的班 */
  schedules?: AgentScheduleItem[];
  /** 統計 API 給的上一次出勤 */
  lastShift?: AgentScheduleItem | null;
  hasError?: boolean;
}

function stubPage({
  agent = rin,
  schedules = [],
  lastShift = null,
  hasError = false,
}: PageStub = {}) {
  useRouteMock.mockReturnValue({ params: { id: agent.id }, query: {} });
  useAgentMock.mockResolvedValue({
    agentInfo: ref(agent),
    agentSchedules: ref(schedules),
    hasError: ref(hasError),
  });
  useStatisticsMock.mockResolvedValue({
    statistics: ref([]),
    lastShifts: ref(lastShift ? { [agent.id]: lastShift } : {}),
    dateRange: ref({ from: '', to: '' }),
    hasError: ref(false),
    isPending: ref(false),
  });
}

describe('/agents/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // 絕對時刻（台北正午）；本地建構式會跟著 runner 時區漂移，見 app/utils/date.ts
    vi.setSystemTime(new Date(`${TODAY}T12:00:00+08:00`));
    stubPage();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * 把 `fileNo` 的渲染路徑整條串起來：`AGENTS` 的欄位 → 本頁的 computed（`padStart`）
   * → `AgentProfile` 的檔案章。
   *
   * 兩側既有的測試都碰不到中間這段：`shared/test/constant.spec.ts` 只驗資料本身，
   * `AgentProfile.spec.ts` 拿的是寫死的 `fileNumber` prop。讀錯欄位、`padStart`
   * 掉了、prop 沒接上，兩邊都會照樣綠燈。
   */
  it('AGENT FILE 編號取自 Agent.fileNo 並補零到三位', async () => {
    // 前提：這條驗的是「1 → 001」這段轉換，資料本身變了要先改這裡
    expect(rin.fileNo).toBe(1);

    const wrapper = await mountSuspended(AgentDetailPage);

    expect(wrapper.get('[data-testid="agent-profile-file-number"]').text()).toBe(
      'AGENT FILE · No. 001'
    );
  });

  it('有排班時顯示班次清單', async () => {
    stubPage({ schedules: [itemAt(TODAY)] });

    const wrapper = await mountSuspended(AgentDetailPage);

    expect(wrapper.find('[data-testid="agent-schedule-list"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="agent-schedule-empty"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="agent-schedule-error"]').exists()).toBe(false);
  });

  it('真的沒排班時顯示「近期無排班」', async () => {
    stubPage({ schedules: [], hasError: false });

    const wrapper = await mountSuspended(AgentDetailPage);

    expect(wrapper.find('[data-testid="agent-schedule-empty"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('近期無排班');
    expect(wrapper.find('[data-testid="agent-schedule-list"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="agent-schedule-error"]').exists()).toBe(false);
  });

  // 這條是重點：班表抓失敗時 agentSchedules 同樣是 []，不能因此宣告「無排班」
  it('班表載入失敗時顯示錯誤狀態，而非「近期無排班」', async () => {
    stubPage({ schedules: [], hasError: true });

    const wrapper = await mountSuspended(AgentDetailPage);

    expect(wrapper.find('[data-testid="agent-schedule-error"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('無法載入班表');
    expect(wrapper.find('[data-testid="agent-schedule-empty"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('近期無排班');
  });

  /**
   * 上一次出勤的來源、取捨規則由 `buildAgentScheduleView` 的測試負責；這裡只釘
   * 「頁面有把統計 API 的資料接進來、畫在對的位置」。
   */
  describe('上一次出勤', () => {
    const rowsOf = (wrapper: VueWrapper) =>
      wrapper.findAll('[data-testid="agent-schedule-row"]').map((row) => ({
        date: row.get('[data-testid="agent-schedule-date"]').text(),
        isLast: row.attributes('data-last'),
      }));

    it('排在清單最前面，後面接今天之後的班', async () => {
      stubPage({
        schedules: [itemAt('2024-10-30'), itemAt('2024-11-02')],
        lastShift: itemAt('2024-10-20'),
      });

      const wrapper = await mountSuspended(AgentDetailPage);

      expect(rowsOf(wrapper)).toEqual([
        { date: '10月20日', isLast: 'true' },
        { date: '10月30日', isLast: 'false' },
        { date: '11月2日', isLast: 'false' },
      ]);
    });

    it('查不到上一次出勤時，清單只有今天之後的班', async () => {
      stubPage({ schedules: [itemAt('2024-10-30')], lastShift: null });

      const wrapper = await mountSuspended(AgentDetailPage);

      expect(rowsOf(wrapper)).toEqual([{ date: '10月30日', isLast: 'false' }]);
    });

    // 當期班表不會每天清；留著的過去日子不該再被當成「近期排班」列出來
    it('當期班表還留著的過去日子只取最近一天當上一次出勤', async () => {
      stubPage({
        schedules: [itemAt('2024-10-28'), itemAt('2024-10-29'), itemAt('2024-10-30')],
      });

      const wrapper = await mountSuspended(AgentDetailPage);

      expect(rowsOf(wrapper)).toEqual([
        { date: '10月29日', isLast: 'true' },
        { date: '10月30日', isLast: 'false' },
      ]);
    });

    // 久未排班的探員：上一次出勤與「近期無排班」要同時看得到
    it('沒有近期排班時，上一次出勤與「近期無排班」一起顯示', async () => {
      stubPage({ schedules: [], lastShift: itemAt('2024-10-20') });

      const wrapper = await mountSuspended(AgentDetailPage);

      expect(rowsOf(wrapper)).toEqual([{ date: '10月20日', isLast: 'true' }]);
      expect(wrapper.find('[data-testid="agent-schedule-empty"]').exists()).toBe(true);
    });

    // 少了當期班表那一半，統計給的上一次出勤可能已經不是最近的一次；整塊只給錯誤狀態
    it('班表載入失敗時不顯示上一次出勤', async () => {
      stubPage({ schedules: [], lastShift: itemAt('2024-10-20'), hasError: true });

      const wrapper = await mountSuspended(AgentDetailPage);

      expect(wrapper.find('[data-testid="agent-schedule-error"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="agent-schedule-row"]').exists()).toBe(false);
    });

    describe('卒業探員不顯示上一次出勤', () => {
      it('統計有給上一次出勤也不畫，只剩「近期無排班」', async () => {
        // 前提：這位探員的卒業標記還在，否則下面驗的就只是一般探員
        expect(graduated.isGraduated).toBe(true);
        stubPage({ agent: graduated, lastShift: itemAt('2024-10-20') });

        const wrapper = await mountSuspended(AgentDetailPage);

        expect(wrapper.find('[data-last="true"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="agent-schedule-empty"]').exists()).toBe(true);
        expect(wrapper.text()).toContain('近期無排班');
      });

      // 上一次出勤有第二個來源：當期班表還沒清掉的過去日子。只在統計 API 那一側
      // 擋卒業探員的話，剛卒業的人會從這條路漏出來 —— 所以是在頁面擋
      it('剛卒業、當期班表還留著過去的列時也不畫', async () => {
        stubPage({ agent: graduated, schedules: [itemAt('2024-10-29')] });

        const wrapper = await mountSuspended(AgentDetailPage);

        expect(rowsOf(wrapper)).toEqual([]);
        expect(wrapper.find('[data-testid="agent-schedule-empty"]').exists()).toBe(true);
      });

      // 拿掉的只有上一次出勤；班表上真的還排著的班不能跟著不見
      it('今天之後的班照常列出', async () => {
        stubPage({
          agent: graduated,
          schedules: [itemAt('2024-10-30')],
          lastShift: itemAt('2024-10-20'),
        });

        const wrapper = await mountSuspended(AgentDetailPage);

        expect(rowsOf(wrapper)).toEqual([{ date: '10月30日', isLast: 'false' }]);
      });
    });
  });
});
