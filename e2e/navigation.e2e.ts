import { describe, expect, it, vi } from 'vitest';
import type { ActiveModule } from '../src/types';
import { buildNavItems, type NavHandlers } from '../src/utils/navigation';
import { readWorkspaceFile } from './setup';

const ALL_MODULES: ActiveModule[] = [
  'hub',
  'loan',
  'store',
  'expenses',
  'mypayments',
  'settings',
];

function makeHandlers(overrides: Partial<NavHandlers> = {}): NavHandlers {
  return {
    loanTab: 'dashboard',
    storeTab: 'dashboard',
    expensesTab: 'dashboard',
    myPaymentsTab: 'dashboard',
    hasPendingBnpl: false,
    onGoHub: vi.fn(),
    onOpenModule: vi.fn(),
    onSelectLoanTab: vi.fn(),
    onSelectStoreTab: vi.fn(),
    onSelectExpensesTab: vi.fn(),
    onSelectMyPaymentsTab: vi.fn(),
    ...overrides,
  };
}

describe('F3: Unified Hub navigation', () => {
  it('[T1-F3-01] root hub nav places Hub (home icon, active=true) at index 0 before Lending/Store/Expenses', () => {
    const items = buildNavItems('hub', false, makeHandlers());
    expect(items[0]).toMatchObject({
      id: 'hub',
      label: 'Hub',
      icon: 'home',
      active: true,
    });
    expect(items.map((i) => i.id)).toEqual(['hub', 'loan', 'store', 'expenses']);
  });

  it('[T1-F3-02] store module nav places Hub (active=false) at index 0 before store sub-tabs', () => {
    const items = buildNavItems(
      'store',
      false,
      makeHandlers({ storeTab: 'pos' })
    );
    expect(items[0]).toMatchObject({
      id: 'hub',
      label: 'Hub',
      icon: 'home',
      active: false,
    });
    expect(items.map((i) => i.label)).toEqual([
      'Hub',
      'Dashboard',
      'POS',
      'Inventory',
      'Out Logs',
    ]);
    expect(items[2].active).toBe(true);
  });

  it('[T1-F3-03] loan and expenses modules place Hub at index 0 before module tabs', () => {
    const loanItems = buildNavItems('loan', false, makeHandlers());
    expect(loanItems[0]).toMatchObject({
      id: 'hub',
      label: 'Hub',
      icon: 'home',
      active: false,
    });
    expect(loanItems.map((i) => i.label)).toEqual([
      'Hub',
      'Dashboard',
      'Calculator',
      'Ledger',
    ]);

    const expItems = buildNavItems('expenses', true, makeHandlers());
    expect(expItems[0]).toMatchObject({
      id: 'hub',
      label: 'Hub',
      icon: 'home',
      active: false,
    });
    expect(expItems.map((i) => i.label)).toEqual([
      'Hub',
      'Dashboard',
      'Expenses',
    ]);
  });

  it('[T1-F3-04] settings and admin mypayments place Hub at index 0', () => {
    const settingsItems = buildNavItems('settings', true, makeHandlers());
    expect(settingsItems[0]).toMatchObject({
      id: 'hub',
      label: 'Hub',
      icon: 'home',
      active: false,
    });

    const mpItems = buildNavItems(
      'mypayments',
      true,
      makeHandlers({ myPaymentsTab: 'loans' })
    );
    expect(mpItems[0]).toMatchObject({
      id: 'hub',
      label: 'Hub',
      icon: 'home',
      active: false,
    });
    expect(mpItems.map((i) => i.label)).toEqual([
      'Hub',
      'Dashboard',
      'My Loans',
      'My Notes',
    ]);
  });

  it('[T1-F3-05] AppShell uses buildNavItems, maps home->Home icon, and removes Switch Module & Home Hub', () => {
    const shellSrc = readWorkspaceFile('src/components/layout/AppShell.tsx');
    expect(shellSrc).toContain('buildNavItems');
    expect(shellSrc).toMatch(/home:\s*Home/);
    expect(shellSrc).toContain('aria-label="Primary"');
    expect(shellSrc).toContain('aria-label="Mobile Navigation"');
    expect(shellSrc).not.toContain('Switch Module');
    expect(shellSrc).not.toContain('Home Hub');
  });

  it('[T1-F3-06] clicking index-0 Hub item invokes onGoHub from every module', () => {
    for (const mod of ALL_MODULES) {
      const handlers = makeHandlers();
      const items = buildNavItems(mod, true, handlers);
      items[0].onClick();
      expect(handlers.onGoHub).toHaveBeenCalledTimes(1);
    }
  });

  it('[T2-F3-01] enforces index-0 Hub invariant across all 12 (ActiveModule x isAdminMode) combinations', () => {
    for (const mod of ALL_MODULES) {
      for (const isAdminMode of [false, true]) {
        const items = buildNavItems(mod, isAdminMode, makeHandlers());
        expect(items[0]).toMatchObject({
          id: 'hub',
          label: 'Hub',
          icon: 'home',
          active: mod === 'hub',
        });
        expect(items.filter((i) => i.id === 'hub')).toHaveLength(1);
        expect(items.map((i) => i.label)).not.toContain('Home Hub');
        expect(items.map((i) => i.label)).not.toContain('Switch Module');
      }
    }
  });

  it('[T2-F3-02] Safe Mode gates mypayments out of nav and AppContext lockAdmin resets module to hub', () => {
    const safeItems = buildNavItems('mypayments', false, makeHandlers());
    expect(safeItems.map((i) => i.id)).toEqual([
      'hub',
      'loan',
      'store',
      'expenses',
    ]);

    const ctxSrc = readWorkspaceFile('src/context/AppContext.tsx');
    expect(ctxSrc).toContain('lockAdmin');
    expect(ctxSrc).toMatch(/setActiveModule\([\s\S]*['"]hub['"]/);
  });

  it('[T2-F3-03] AppShell preserves responsive desktop and mobile bottom navigation structures', () => {
    const shellSrc = readWorkspaceFile('src/components/layout/AppShell.tsx');
    expect(shellSrc).toContain('md:flex');
    expect(shellSrc).toContain('md:hidden');
    expect(shellSrc).toContain('min-h-[56px]');
    expect(shellSrc).toContain('repeat(${navItems.length}');
  });

  it('[T2-F3-04] hasPendingBnpl sets badge on loan nav item without placing a badge on Hub', () => {
    const hubItems = buildNavItems(
      'hub',
      false,
      makeHandlers({ hasPendingBnpl: true })
    );
    expect(hubItems[0].badge).toBeUndefined();
    expect(hubItems.find((i) => i.id === 'loan')?.badge).toBe(true);

    const loanItems = buildNavItems(
      'loan',
      false,
      makeHandlers({ hasPendingBnpl: true })
    );
    expect(loanItems[0].badge).toBeUndefined();
    expect(loanItems.find((i) => i.id === 'loan-calc')?.badge).toBe(true);
  });

  it('[T2-F3-05] repeated Hub activation on hub remains stable and HomeHub renders workspace hero', () => {
    const handlers = makeHandlers();
    const items = buildNavItems('hub', false, handlers);
    items[0].onClick();
    items[0].onClick();
    expect(handlers.onGoHub).toHaveBeenCalledTimes(2);

    const hubSrc = readWorkspaceFile('src/components/hub/HomeHub.tsx');
    expect(hubSrc).toContain("openModule('loan')");
    expect(hubSrc).toContain("openModule('store')");
    expect(hubSrc).toContain("openModule('expenses')");
  });
});

describe('F4: Module transitions & reduced motion', () => {
  it('[T1-F4-01] App.tsx wraps active module inside keyed animate-module-enter container', () => {
    const appSrc = readWorkspaceFile('src/App.tsx');
    expect(appSrc).toMatch(
      /<div\s+key=\{activeModule\}\s+className="animate-module-enter">/
    );
  });

  it('[T1-F4-02] all 6 ActiveModule routes render inside the single keyed transition wrapper', () => {
    const appSrc = readWorkspaceFile('src/App.tsx');
    const routerBlock = appSrc.slice(
      appSrc.indexOf('key={activeModule}'),
      appSrc.indexOf('</>')
    );
    for (const mod of ALL_MODULES) {
      expect(routerBlock).toContain(`activeModule === '${mod}'`);
    }
  });

  it('[T1-F4-03] index.css defines .animate-module-enter with non-zero keyframes animation', () => {
    const css = readWorkspaceFile('src/index.css');
    expect(css).toContain('.animate-module-enter');
    const match = css.match(
      /\.animate-module-enter\s*\{[^}]*animation:\s*(\w+)\s+\d+ms/
    );
    expect(match).not.toBeNull();
    const animName = match![1];
    expect(css).toMatch(new RegExp(`@keyframes\\s+${animName}\\b`));
  });

  it('[T1-F4-04] index.css disables .animate-module-enter animation under prefers-reduced-motion: reduce', () => {
    const css = readWorkspaceFile('src/index.css');
    expect(css).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.animate-module-enter[\s\S]*animation:\s*none/
    );
  });

  it('[T1-F4-05] MainRouter gates module container on isDbReady alongside SplashScreen', () => {
    const appSrc = readWorkspaceFile('src/App.tsx');
    expect(appSrc).toContain('<SplashScreen visible={showSplash} />');
    expect(appSrc).toMatch(/\{isDbReady\s*&&\s*\(\s*<div key=\{activeModule\}/);
  });

  it('[T2-F4-01] splash gate prevents mounting animate-module-enter before isDbReady is true', () => {
    const appSrc = readWorkspaceFile('src/App.tsx');
    const splashPos = appSrc.indexOf('<SplashScreen');
    const enterPos = appSrc.indexOf('animate-module-enter');
    expect(splashPos).toBeGreaterThan(-1);
    expect(enterPos).toBeGreaterThan(splashPos);
    expect(appSrc).toContain('{isDbReady &&');
  });

  it('[T2-F4-02] transition key depends solely on activeModule (sub-tab changes do not remount module)', () => {
    const appSrc = readWorkspaceFile('src/App.tsx');
    expect(appSrc).toContain('key={activeModule}');
    expect(appSrc).not.toContain('storeTab');
    expect(appSrc).not.toContain('loanTab');
  });

  it('[T2-F4-03] module entrance keyframes settle at opacity: 1 and translateY(0)', () => {
    const css = readWorkspaceFile('src/index.css');
    const match = css.match(
      /\.animate-module-enter\s*\{[^}]*animation:\s*(\w+)\s+\d+ms/
    );
    expect(match).not.toBeNull();
    const animName = match![1];
    expect(css).toMatch(
      new RegExp(
        `@keyframes\\s+${animName}[\\s\\S]*from\\s*\\{[^}]*opacity:\\s*0[\\s\\S]*to\\s*\\{[^}]*opacity:\\s*1[^}]*translateY\\(0\\)`
      )
    );
  });

  it('[T2-F4-04] prefers-reduced-motion block cleanly sets animation: none on .animate-module-enter', () => {
    const css = readWorkspaceFile('src/index.css');
    const reducedBlock = css.slice(
      css.indexOf('prefers-reduced-motion: reduce')
    );
    expect(reducedBlock).toContain('.animate-module-enter');
    expect(reducedBlock).toContain('animation: none');
  });

  it('[T2-F4-05] module entrance animation duration is responsive (<= 400ms)', () => {
    const css = readWorkspaceFile('src/index.css');
    const match = css.match(/\.animate-module-enter\s*\{[^}]*animation:\s*\w+\s+(\d+)ms/);
    expect(match).not.toBeNull();
    const durationMs = Number(match![1]);
    expect(durationMs).toBeGreaterThan(0);
    expect(durationMs).toBeLessThanOrEqual(400);
  });
});
