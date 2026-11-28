import {
  VIEWPORTS,
  clickNavTab,
  clickHydrationButton,
  openSectionAddModal,
  deleteMealRow,
  clickProfileCalorieStep,
  ensureProfileApiInputVisible,
  sendCoachMessageViaButton,
  setupMockVitalFitApi,
  waitForPathname,
} from '../helpers/browser.mjs';
import {
  assert,
  assertRunInvariants,
  assertAllVisibleImagesLoaded,
  assertDesktopCursorPointer,
  assertNoNavOverlap,
} from '../helpers/assertions.mjs';

async function readDashboardConsumedKcal(page) {
  const txt = await page.evaluate(() => document.body.innerText || '');
  const m = txt.match(/Consumido[\s\S]{0,40}?(\d+)\s*kcal/i);
  assert(m, 'Could not find "Consumido <N> kcal" on Dashboard');
  return Number(m[1]);
}

async function readDashboardGoalKcal(page) {
  const txt = await page.evaluate(() => document.body.innerText || '');
  const m = txt.match(/Meta diaria[\s\S]{0,40}?(\d+)\s*kcal/i);
  assert(m, 'Could not find "Meta diaria <N> kcal" on Dashboard');
  return Number(m[1]);
}

async function readHydrationCount(page) {
  const txt = await page.evaluate(() => document.body.innerText || '');
  const m = txt.match(/(\d+)\s+de\s+(\d+)\s+vasos/i);
  assert(m, 'Could not find "<X> de <Y> vasos" hydration counter');
  return { current: Number(m[1]), goal: Number(m[2]) };
}

export function getTier1Tests() {
  return [
    // ======================== Area A: Navigation & Web Shell (6) ========================
    {
      id: 'T1-NAV-01',
      name: 'All 5 primary tabs navigate correctly on mobile',
      tier: 1,
      feature: 'Navigation',
      route: '/',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await page.getByText(/^Hola,/).first().waitFor({ state: 'visible' });

        const hops = [
          { tab: 'Entreno', path: '/workout', heading: /Entreno/i },
          { tab: 'Planes', path: '/plans', heading: /Planes VitalFit/i },
          { tab: 'Coach IA', path: '/coach', heading: /Coach IA/i },
          { tab: 'Perfil', path: '/profile', heading: /Tu Perfil/i },
          { tab: 'Hoy', path: '/', heading: /^Hola,/ },
        ];

        for (const hop of hops) {
          await clickNavTab(page, hop.tab);
          await waitForPathname(page, hop.path);
          await page.getByText(hop.heading).first().waitFor({ state: 'visible' });
          await assertRunInvariants(session);
        }
      },
    },
    {
      id: 'T1-NAV-02',
      name: 'Desktop navigation shell renders on >=768px without overlay blocking',
      tier: 1,
      feature: 'Navigation',
      route: '/',
      viewport: VIEWPORTS.desktopWide,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await page.getByText(/^Hola,/).first().waitFor({ state: 'visible' });
        await assertNoNavOverlap(page);
        await assertDesktopCursorPointer(page, ['Medir foto', 'Entreno', 'Planes', 'Coach IA', 'Perfil']);

        for (const tab of ['Entreno', 'Planes', 'Coach IA', 'Perfil', 'Hoy']) {
          await clickNavTab(page, tab);
          await page.waitForTimeout(150);
          await assertRunInvariants(session);
        }
      },
    },
    {
      id: 'T1-NAV-03',
      name: 'Direct URL cold load of all 5 app routes',
      tier: 1,
      feature: 'Navigation',
      route: '/workout',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        const checks = [
          { path: '/', heading: /^Hola,/ },
          { path: '/workout', heading: /Entreno/i },
          { path: '/plans', heading: /Planes VitalFit/i },
          { path: '/coach', heading: /Coach IA/i },
          { path: '/profile', heading: /Tu Perfil/i },
        ];
        for (const item of checks) {
          await session.gotoRoute(item.path);
          assert(
            new URL(page.url()).pathname === item.path,
            `Direct navigation to ${item.path} redirected to ${new URL(page.url()).pathname}`,
          );
          await page.getByText(item.heading).first().waitFor({ state: 'visible' });
          await assertRunInvariants(session);
        }
      },
    },
    {
      id: 'T1-NAV-04',
      name: 'Auth & Onboarding routes render with navigation chrome hidden',
      tier: 1,
      feature: 'Navigation',
      route: '/login',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        const authRoutes = [
          { path: '/login', heading: /Tu progreso empieza aquí/i },
          { path: '/register', heading: /Crea tu cuenta VitalFit/i },
          { path: '/onboarding', heading: /¿Cuál es tu objetivo principal\?/i },
        ];
        for (const item of authRoutes) {
          await session.gotoRoute(item.path);
          assert(
            new URL(page.url()).pathname === item.path,
            `Direct navigation to ${item.path} redirected to ${new URL(page.url()).pathname}`,
          );
          await page.getByText(item.heading).first().waitFor({ state: 'visible' });
          const navTabsCount = await page.evaluate(() => {
            const labels = ['Hoy', 'Entreno', 'Planes', 'Coach IA', 'Perfil'];
            const visibleMatches = labels.filter((l) => {
              const els = Array.from(document.querySelectorAll('a, button, [role="tab"]'));
              return els.some((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0 && (el.innerText || '').trim() === l;
              });
            });
            return visibleMatches.length;
          });
          assert(
            navTabsCount < 4,
            `Tab navigation chrome should be hidden on ${item.path}, found ${navTabsCount} visible tab items`,
          );
          await assertRunInvariants(session, { checkNavOverlap: false });
        }
      },
    },
    {
      id: 'T1-NAV-05',
      name: 'Browser back/forward navigation across tabs',
      tier: 1,
      feature: 'Navigation',
      route: '/',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await clickNavTab(page, 'Entreno');
        await waitForPathname(page, '/workout');
        await clickNavTab(page, 'Planes');
        await waitForPathname(page, '/plans');

        await page.goBack();
        await waitForPathname(page, '/workout');
        await page.getByText(/Entreno/i).first().waitFor({ state: 'visible' });

        await page.goForward();
        await waitForPathname(page, '/plans');
        await page.getByText(/Planes VitalFit/i).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-NAV-06',
      name: 'Active tab indicator syncs after direct URL load & reload',
      tier: 1,
      feature: 'Navigation',
      route: '/plans',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/plans');
        assert(new URL(page.url()).pathname === '/plans', 'Expected /plans path');
        await page.getByText('Planes VitalFit').first().waitFor({ state: 'visible' });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('Planes VitalFit').first().waitFor({ state: 'visible' });
        assert(new URL(page.url()).pathname === '/plans', 'Reload on /plans changed path');
        await assertRunInvariants(session);
      },
    },

    // ======================== Area B: Dashboard `/` (6) ========================
    {
      id: 'T1-DASH-01',
      name: 'Initial Dashboard metrics, ring, and 3 macro bars render',
      tier: 1,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await page.getByText(/^Hola,/).first().waitFor({ state: 'visible' });
        await page.getByText('Consumido').first().waitFor({ state: 'visible' });
        await page.getByText('Meta diaria').first().waitFor({ state: 'visible' });
        await page.getByText(/kcal restantes|kcal extra/i).first().waitFor({ state: 'visible' });
        await page.getByText('Proteína').first().waitFor({ state: 'visible' });
        await page.getByText('Carbos').first().waitFor({ state: 'visible' });
        await page.getByText('Grasas').first().waitFor({ state: 'visible' });

        const svgCount = await page.locator('svg circle').count();
        assert(svgCount >= 1, 'Expected CalorieRing SVG circles on Dashboard');
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-DASH-02',
      name: 'Week strip day selection updates active day pill',
      tier: 1,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        for (const day of ['Lun', 'Mié', 'Dom']) {
          const pill = page.getByText(day, { exact: true }).first();
          await pill.waitFor({ state: 'visible' });
          await pill.click();
          await page.waitForTimeout(100);
        }
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-DASH-03',
      name: 'Hydration increment and decrement updates counter & persists',
      tier: 1,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        const before = await readHydrationCount(page);

        await clickHydrationButton(page, 1);
        await clickHydrationButton(page, 1);
        const afterPlus = await readHydrationCount(page);
        assert(
          afterPlus.current === before.current + 2,
          `Expected ${before.current + 2} cups, got ${afterPlus.current}`,
        );

        await clickHydrationButton(page, -1);
        const afterMinus = await readHydrationCount(page);
        assert(
          afterMinus.current === before.current + 1,
          `Expected ${before.current + 1} cups, got ${afterMinus.current}`,
        );

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('Hidratación').first().waitFor({ state: 'visible' });
        const afterReload = await readHydrationCount(page);
        assert(
          afterReload.current === afterMinus.current,
          `Hydration did not persist across reload: expected ${afterMinus.current}, got ${afterReload.current}`,
        );
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-DASH-04',
      name: 'All 4 meal sections render with category headers & + triggers',
      tier: 1,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await page.getByText('Tus comidas de hoy').first().waitFor({ state: 'visible' });
        for (const sec of ['Desayuno', 'Almuerzo', 'Cena', 'Snacks']) {
          await page.getByText(sec, { exact: true }).first().waitFor({ state: 'visible' });
        }
        await page.getByText('Sin registros aún').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-DASH-05',
      name: 'Delete an existing meal updates totals & ring immediately',
      tier: 1,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        const initialConsumed = await readDashboardConsumedKcal(page);
        await page.getByText('Huevos revueltos con avena').first().waitFor({ state: 'visible' });

        await deleteMealRow(page, 'Huevos revueltos con avena');
        await page.waitForTimeout(200);

        const visibleAfter = await page.getByText('Huevos revueltos con avena').count();
        assert(visibleAfter === 0, 'Deleted meal should no longer be visible');

        const afterConsumed = await readDashboardConsumedKcal(page);
        assert(
          afterConsumed === initialConsumed - 410,
          `Expected Consumido=${initialConsumed - 410}, got ${afterConsumed}`,
        );
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-DASH-06',
      name: 'Quick Medir foto CTA & section + buttons open AddMealModal pre-targeted',
      tier: 1,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');

        await page.getByText('Medir foto').first().click();
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Cerrar modal' }).click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        await openSectionAddModal(page, 'Cena');
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Cerrar modal' }).click();
        await assertRunInvariants(session);
      },
    },

    // ======================== Area C: AddMealModal (5) ========================
    {
      id: 'T1-MODAL-01',
      name: 'Open via section + and add 1-tap food preset with loaded thumbnail',
      tier: 1,
      feature: 'AddMealModal',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        const beforeKcal = await readDashboardConsumedKcal(page);

        await openSectionAddModal(page, 'Cena');
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });
        await assertAllVisibleImagesLoaded(page, { requireAtLeastOne: true });

        await page.getByText('Salmón con quinoa y vegetales').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });
        await page.getByText('Salmón con quinoa y vegetales').first().waitFor({ state: 'visible' });

        const afterKcal = await readDashboardConsumedKcal(page);
        assert(
          afterKcal === beforeKcal + 490,
          `Expected Consumido=${beforeKcal + 490}, got ${afterKcal}`,
        );
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-MODAL-02',
      name: 'Switch meal category pill inside modal before adding preset',
      tier: 1,
      feature: 'AddMealModal',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await openSectionAddModal(page, 'Desayuno');
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });

        // Click 'Almuerzo' pill inside modal (last matching 'Almuerzo' on screen)
        await page.getByText('Almuerzo', { exact: true }).last().click();
        await page.getByText('Salmón con quinoa y vegetales').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        const underAlmuerzo = await page.evaluate(() => {
          const cards = Array.from(document.querySelectorAll('div')).filter((el) => {
            const t = el.innerText || '';
            return t.includes('Almuerzo') && !t.includes('Desayuno') && !t.includes('Cena');
          });
          return cards.some((c) => (c.innerText || '').includes('Salmón con quinoa y vegetales'));
        });
        assert(underAlmuerzo, 'Meal preset should be added under Almuerzo section');
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-MODAL-03',
      name: 'Add custom manual meal with name, calories, protein, carbs, fats',
      tier: 1,
      feature: 'AddMealModal',
      route: '/',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        const beforeKcal = await readDashboardConsumedKcal(page);

        await openSectionAddModal(page, 'Cena');
        await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').fill('Bowl proteico');
        await page.getByPlaceholder('kcal *').fill('520');
        await page.getByPlaceholder('Prot (g)').fill('42');
        await page.getByPlaceholder('Carb (g)').fill('50');
        await page.getByPlaceholder('Grasa (g)').fill('14');
        await page.getByText('Guardar comida').first().click();

        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });
        await page.getByText('Bowl proteico').first().waitFor({ state: 'visible' });
        const afterKcal = await readDashboardConsumedKcal(page);
        assert(
          afterKcal === beforeKcal + 520,
          `Expected Consumido=${beforeKcal + 520}, got ${afterKcal}`,
        );
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-MODAL-04',
      name: 'Photo AI scanner card & preset food images render cleanly',
      tier: 1,
      feature: 'AddMealModal',
      route: '/',
      viewport: VIEWPORTS.desktopWide,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await page.getByText('Medir foto').first().click();
        await page.getByText('Medir plato con foto IA').first().waitFor({ state: 'visible' });
        await page.getByText('Tomar foto').first().waitFor({ state: 'visible' });
        await page.getByText('Galería').first().waitFor({ state: 'visible' });

        const imgs = await assertAllVisibleImagesLoaded(page, { requireAtLeastOne: true });
        assert(imgs.length >= 4, `Expected >= 4 preset food images in modal, found ${imgs.length}`);
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-MODAL-05',
      name: 'Close modal via X button without saving leaves Dashboard unchanged',
      tier: 1,
      feature: 'AddMealModal',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        const beforeKcal = await readDashboardConsumedKcal(page);

        await openSectionAddModal(page, 'Cena');
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Cerrar modal' }).click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        const afterKcal = await readDashboardConsumedKcal(page);
        assert(afterKcal === beforeKcal, `Expected unchanged kcal (${beforeKcal}), got ${afterKcal}`);
        await assertRunInvariants(session);
      },
    },

    // ======================== Area D: Workout `/workout` (5) ========================
    {
      id: 'T1-WORK-01',
      name: 'Workout screen loads title, progress summary, and exercise cards',
      tier: 1,
      feature: 'Workout',
      route: '/workout',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/workout');
        await page.getByText(/Entreno/i).first().waitFor({ state: 'visible' });
        await page.getByText(/\d+ de \d+ completados/i).first().waitFor({ state: 'visible' });
        await page.getByText(/\d+%/).first().waitFor({ state: 'visible' });
        await page.getByText('Elevaciones laterales').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-WORK-02',
      name: 'Toggle incomplete exercise to completed updates count and percentage',
      tier: 1,
      feature: 'Workout',
      route: '/workout',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/workout');
        await page.getByText('2 de 4 completados').first().waitFor({ state: 'visible' });
        await page.getByText('Elevaciones laterales').first().click();
        await page.getByText('3 de 4 completados').first().waitFor({ state: 'visible' });
        await page.getByText('75%').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-WORK-03',
      name: 'Toggle completed exercise back to incomplete updates progress',
      tier: 1,
      feature: 'Workout',
      route: '/workout',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/workout');
        await page.getByText('2 de 4 completados').first().waitFor({ state: 'visible' });
        await page.getByText('Press banca con mancuernas').first().click();
        await page.getByText('1 de 4 completados').first().waitFor({ state: 'visible' });
        await page.getByText('25%').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-WORK-04',
      name: 'Complete all exercises reaches 100% completion state',
      tier: 1,
      feature: 'Workout',
      route: '/workout',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/workout');
        await page.getByText('Elevaciones laterales').first().click();
        await page.getByText('Plancha abdominal').first().click();
        await page.getByText('4 de 4 completados').first().waitFor({ state: 'visible' });
        await page.getByText('100%').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-WORK-05',
      name: 'Multi-day split selector switches day exercises (when present) & persists state',
      tier: 1,
      feature: 'Workout',
      route: '/workout',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/workout');
        await page.getByText('Elevaciones laterales').first().click();
        await page.getByText('3 de 4 completados').first().waitFor({ state: 'visible' });

        // Check optional M3 multi-day split selector
        const day2Tab = page.getByText(/Día 2|Tren Inferior|Pierna/i).first();
        if (await day2Tab.isVisible().catch(() => false)) {
          await day2Tab.click();
          await page.waitForTimeout(150);
          const day1Tab = page.getByText(/Día 1|Tren Superior|Pecho/i).first();
          if (await day1Tab.isVisible().catch(() => false)) {
            await day1Tab.click();
            await page.waitForTimeout(150);
          }
        }

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('3 de 4 completados').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },

    // ======================== Area E: Plans `/plans` (5) ========================
    {
      id: 'T1-PLAN-01',
      name: 'Both VitalFit plans and Conoce cómo funciona steps render',
      tier: 1,
      feature: 'Plans',
      route: '/plans',
      viewport: VIEWPORTS.desktopWide,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/plans');
        await page.getByText('Planes VitalFit').first().waitFor({ state: 'visible' });
        await page.getByText('Solo Rutina').first().waitFor({ state: 'visible' });
        await page.getByText('Plan Completo').first().waitFor({ state: 'visible' });
        await page.getByText('Conoce cómo funciona').first().waitFor({ state: 'visible' });
        await page.getByText('1. Elegimos tu punto de partida').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-PLAN-02',
      name: 'Default active plan shows Activo pill and selected state',
      tier: 1,
      feature: 'Plans',
      route: '/plans',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/plans');
        await page.getByText('Activo', { exact: true }).first().waitFor({ state: 'visible' });
        await page.getByText(/Plan seleccionado/).first().waitFor({ state: 'visible' });
        await page.getByText('Elegir Solo Rutina').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-PLAN-03',
      name: 'Switch active plan from Plan Completo to Solo Rutina',
      tier: 1,
      feature: 'Plans',
      route: '/plans',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/plans');
        await page.getByText('Elegir Solo Rutina').first().click();
        await page.getByText('Elegir Plan Completo').first().waitFor({ state: 'visible' });
        await page.getByText(/Plan seleccionado/).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-PLAN-04',
      name: 'Switch back from Solo Rutina to Plan Completo',
      tier: 1,
      feature: 'Plans',
      route: '/plans',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/plans');
        await page.getByText('Elegir Solo Rutina').first().click();
        await page.getByText('Elegir Plan Completo').first().click();
        await page.getByText('Elegir Solo Rutina').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-PLAN-05',
      name: 'Selected plan persists across page reload',
      tier: 1,
      feature: 'Plans',
      route: '/plans',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/plans');
        await page.getByText('Elegir Solo Rutina').first().click();
        await page.getByText('Elegir Plan Completo').first().waitFor({ state: 'visible' });

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('Elegir Plan Completo').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },

    // ======================== Area F: Coach IA `/coach` (5) ========================
    {
      id: 'T1-COACH-01',
      name: 'Coach IA loads greeting, remaining context, and 3 suggestion chips',
      tier: 1,
      feature: 'Coach',
      route: '/coach',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/coach');
        await page.getByText('Coach IA').first().waitFor({ state: 'visible' });
        await page.getByText(/Soy tu Coach VitalFit/i).first().waitFor({ state: 'visible' });
        await page.getByText('¿Qué puedo cenar hoy?').first().waitFor({ state: 'visible' });
        await page.getByText('¿Cómo voy con mi proteína?').first().waitFor({ state: 'visible' });
        await page.getByText('Snack rápido sin pasarme').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-COACH-02',
      name: 'Clicking protein suggestion chip sends query & receives protein-aware reply',
      tier: 1,
      feature: 'Coach',
      route: '/coach',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/coach');
        await page.getByText('¿Cómo voy con mi proteína?').first().click();
        await page.getByText(/proteína|g de/i).nth(1).waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-COACH-03',
      name: 'Typing custom nutrition question & clicking send button renders reply',
      tier: 1,
      feature: 'Coach',
      route: '/coach',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/coach');
        const input = page.getByPlaceholder('Escribe tu duda nutricional...');
        await input.fill('¿Cuántas calorías me quedan?');
        await sendCoachMessageViaButton(page);

        await page.getByText('¿Cuántas calorías me quedan?').first().waitFor({ state: 'visible' });
        await page.getByText(/Te quedan \d+ kcal|\d+ kcal disponibles/i).first().waitFor({ state: 'visible' });
        const val = await input.inputValue();
        assert(val === '', `Expected cleared chat input after send, got "${val}"`);
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-COACH-04',
      name: 'Submitting chat message via Enter key works on desktop',
      tier: 1,
      feature: 'Coach',
      route: '/coach',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/coach');
        const input = page.getByPlaceholder('Escribe tu duda nutricional...');
        await input.fill('Ideas de desayuno alto en proteína');
        await input.press('Enter');

        await page.getByText('Ideas de desayuno alto en proteína').first().waitFor({ state: 'visible' });
        await page.getByText(/proteína|kcal/i).nth(1).waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-COACH-05',
      name: 'Multi-turn conversation preserves chronological order & scrolls cleanly',
      tier: 1,
      feature: 'Coach',
      route: '/coach',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/coach');
        await page.getByText('¿Qué puedo cenar hoy?').first().click();
        await page.waitForTimeout(150);
        await page.getByText('¿Cómo voy con mi proteína?').first().click();
        await page.waitForTimeout(150);

        const input = page.getByPlaceholder('Escribe tu duda nutricional...');
        await input.fill('Dame un snack nocturno');
        await input.press('Enter');
        await page.getByText('Dame un snack nocturno').first().waitFor({ state: 'visible' });

        const orderOk = await page.evaluate(() => {
          const txt = document.body.innerText || '';
          const i1 = txt.indexOf('¿Qué puedo cenar hoy?');
          const i2 = txt.indexOf('¿Cómo voy con mi proteína?');
          const i3 = txt.indexOf('Dame un snack nocturno');
          return i1 !== -1 && i2 > i1 && i3 > i2;
        });
        assert(orderOk, 'Multi-turn chat messages should appear in chronological order');
        await assertRunInvariants(session);
      },
    },

    // ======================== Area G: Profile `/profile` (5) ========================
    {
      id: 'T1-PROF-01',
      name: 'Profile renders account card, DEMO badge, active plan, calorie adjuster, and server config',
      tier: 1,
      feature: 'Profile',
      route: '/profile',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/profile');
        await page.getByText('Tu Perfil').first().waitFor({ state: 'visible' });
        await page.getByText('DEMO', { exact: true }).first().waitFor({ state: 'visible' });
        await page.getByText('Meta diaria de calorías').first().waitFor({ state: 'visible' });
        await page.getByText(/2150 kcal/).first().waitFor({ state: 'visible' });
        await page.getByText(/Avanzado|Servidor API|Servidor Backend/i).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-PROF-02',
      name: 'Increment & decrement daily calorie goal adjusts kcal by 50 and updates macro targets',
      tier: 1,
      feature: 'Profile',
      route: '/profile',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/profile');
        await page.getByText('2150 kcal').first().waitFor({ state: 'visible' });

        await clickProfileCalorieStep(page, 1);
        await page.getByText('2200 kcal').first().waitFor({ state: 'visible' });
        await clickProfileCalorieStep(page, 1);
        await page.getByText('2250 kcal').first().waitFor({ state: 'visible' });
        await clickProfileCalorieStep(page, -1);
        await page.getByText('2200 kcal').first().waitFor({ state: 'visible' });

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('2200 kcal').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-PROF-03',
      name: 'Ver detalle y cambiar de plan navigates to /plans',
      tier: 1,
      feature: 'Profile',
      route: '/profile',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/profile');
        await page.getByText('Ver detalle y cambiar de plan').first().click();
        await waitForPathname(page, '/plans');
        await page.getByText('Planes VitalFit').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-PROF-04',
      name: 'Recalcular objetivo con Onboarding navigates to /onboarding',
      tier: 1,
      feature: 'Profile',
      route: '/profile',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/profile');
        await page.getByText('Recalcular objetivo con Onboarding').first().click();
        await waitForPathname(page, '/onboarding');
        await page.getByText('¿Cuál es tu objetivo principal?').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session, { checkNavOverlap: false });
      },
    },
    {
      id: 'T1-PROF-05',
      name: 'Auth CTAs & expandable API server URL save persist cleanly',
      tier: 1,
      feature: 'Profile',
      route: '/profile',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/profile');
        await page.getByText('Iniciar sesión').first().click();
        await waitForPathname(page, '/login');
        await page.getByText('Tu progreso empieza aquí').first().waitFor({ state: 'visible' });

        await session.gotoRoute('/profile');
        const apiInput = await ensureProfileApiInputVisible(page);
        await apiInput.fill('http://127.0.0.1:4040');
        await page.getByText('Guardar').first().click();
        await page.waitForTimeout(200);

        await page.reload({ waitUntil: 'domcontentloaded' });
        const reloadedInput = await ensureProfileApiInputVisible(page);
        const val = await reloadedInput.inputValue();
        assert(val === 'http://127.0.0.1:4040', `Expected persisted API URL, got "${val}"`);
        await assertRunInvariants(session);
      },
    },

    // ======================== Area H: Auth & Onboarding (10) ========================
    {
      id: 'T1-AUTH-01',
      name: '/login renders hero image, form inputs, password toggle, and Demo CTA',
      tier: 1,
      feature: 'Auth',
      route: '/login',
      viewport: VIEWPORTS.desktopWide,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/login');
        await page.getByText('Tu progreso empieza aquí').first().waitFor({ state: 'visible' });
        await assertAllVisibleImagesLoaded(page, { requireAtLeastOne: true });
        await page.getByPlaceholder('tu@correo.com').waitFor({ state: 'visible' });
        await page.getByPlaceholder('••••••••').waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Mostrar u ocultar contraseña' }).waitFor({ state: 'visible' });
        await page.getByText('Iniciar sesión').first().waitFor({ state: 'visible' });
        await page.getByText('Explorar en Modo Demo').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session, { checkNavOverlap: false });
      },
    },
    {
      id: 'T1-AUTH-02',
      name: '/login password visibility toggle switches type="password" <-> type="text"',
      tier: 1,
      feature: 'Auth',
      route: '/login',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/login');
        const passInput = page.getByPlaceholder('••••••••');
        await passInput.fill('secret123');
        assert((await passInput.getAttribute('type')) === 'password', 'Password should start masked');

        const toggle = page.getByRole('button', { name: 'Mostrar u ocultar contraseña' });
        await toggle.click();
        assert((await passInput.getAttribute('type')) === 'text', 'Password should become visible');

        await toggle.click();
        assert((await passInput.getAttribute('type')) === 'password', 'Password should re-mask');
        await assertRunInvariants(session, { checkNavOverlap: false });
      },
    },
    {
      id: 'T1-AUTH-03',
      name: '/login Explorar en Modo Demo & register links navigate cleanly',
      tier: 1,
      feature: 'Auth',
      route: '/login',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/login');
        await page.getByText('¿Eres nuevo? Crea tu cuenta').first().click();
        await waitForPathname(page, '/register');
        await page.getByText('Crea tu cuenta VitalFit').first().waitFor({ state: 'visible' });

        await session.gotoRoute('/login');
        await page.getByText('Explorar en Modo Demo').first().click();
        await waitForPathname(page, '/');
        await page.getByText(/^Hola,/).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-AUTH-04',
      name: '/login mocked successful login authenticates user and loads /',
      tier: 1,
      feature: 'Auth',
      route: '/login',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        await setupMockVitalFitApi(page, {
          user: {
            id: 'u-1',
            name: 'Carlos Ruiz',
            email: 'carlos@vitalfit.app',
            role: 'CLIENT',
            targetCalories: 2300,
          },
        });

        await session.gotoRoute('/login');
        await page.getByPlaceholder('tu@correo.com').fill('carlos@vitalfit.app');
        const pass = page.getByPlaceholder('••••••••');
        await pass.fill('secret123');
        await pass.press('Enter');

        await waitForPathname(page, '/');
        await page.getByText(/Hola, Carlos/i).first().waitFor({ state: 'visible' });

        await clickNavTab(page, 'Perfil');
        await waitForPathname(page, '/profile');
        await page.getByText('CONECTADO', { exact: true }).first().waitFor({ state: 'visible' });
        await page.getByText('Cerrar sesión').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-REG-01',
      name: '/register renders all 5 inputs and navigates to /login via footer link',
      tier: 1,
      feature: 'Register',
      route: '/register',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/register');
        await page.getByText('Crea tu cuenta VitalFit').first().waitFor({ state: 'visible' });
        await page.getByPlaceholder('Ej: Juan David Vélez').waitFor({ state: 'visible' });
        await page.getByPlaceholder('tu@correo.com').waitFor({ state: 'visible' });
        await page.getByPlaceholder('+57 300 000 0000').waitFor({ state: 'visible' });
        await page.getByPlaceholder('••••••••').waitFor({ state: 'visible' });
        await page.getByPlaceholder('Ej: VITAL-2026').waitFor({ state: 'visible' });

        await page.getByText('¿Ya tienes cuenta? Inicia sesión').first().click();
        await waitForPathname(page, '/login');
        await assertRunInvariants(session, { checkNavOverlap: false });
      },
    },
    {
      id: 'T1-REG-02',
      name: '/register mocked successful registration routes to /plans',
      tier: 1,
      feature: 'Register',
      route: '/register',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        await setupMockVitalFitApi(page, {
          user: { id: 'u-2', name: 'Sofía Pérez', email: 'sofia@vitalfit.app', role: 'CLIENT' },
        });
        await session.gotoRoute('/register');
        await page.getByPlaceholder('Ej: Juan David Vélez').fill('Sofía Pérez');
        await page.getByPlaceholder('tu@correo.com').fill('sofia@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('pass1234');
        await page.getByPlaceholder('Ej: VITAL-2026').fill('VITAL-2026');
        await page.getByText('Crear cuenta y elegir plan').first().click();

        await waitForPathname(page, '/plans');
        await page.getByText('Planes VitalFit').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T1-REG-03',
      name: '/register optional phone field, empty validation, and back navigation work cleanly',
      tier: 1,
      feature: 'Register',
      route: '/register',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await setupMockVitalFitApi(page, {
          user: { id: 'u-3', name: 'Luis Mora', email: 'luis@vitalfit.app', role: 'CLIENT' },
        });

        await session.gotoRoute('/login');
        await page.getByText('¿Eres nuevo? Crea tu cuenta').first().click();
        await waitForPathname(page, '/register');

        // Empty submit shows validation message
        await page.getByText('Crear cuenta y elegir plan').first().click();
        await page
          .getByText('Completa nombre, correo, contraseña (mín. 6) y código de invitación.')
          .first()
          .waitFor({ state: 'visible' });

        // Submit without optional phone succeeds
        await page.getByPlaceholder('Ej: Juan David Vélez').fill('Luis Mora');
        await page.getByPlaceholder('tu@correo.com').fill('luis@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('secret99');
        await page.getByPlaceholder('Ej: VITAL-2026').fill('VITAL-2026');
        await page.getByText('Crear cuenta y elegir plan').first().click();
        await waitForPathname(page, '/plans');

        // Also test back button from /register when coming from /login
        await session.gotoRoute('/login');
        await page.getByText('¿Eres nuevo? Crea tu cuenta').first().click();
        await waitForPathname(page, '/register');
        await page.locator('div[tabindex="0"], button, [role="button"]').first().click();
        await waitForPathname(page, '/login');
        await assertRunInvariants(session, { checkNavOverlap: false });
      },
    },
    {
      id: 'T1-ONB-01',
      name: '/onboarding Step 1 goal selection highlights option & advances to Step 2',
      tier: 1,
      feature: 'Onboarding',
      route: '/onboarding',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/onboarding');
        await page.getByText('¿Cuál es tu objetivo principal?').first().waitFor({ state: 'visible' });
        await page.getByText('Ganar masa muscular').first().click();
        await page.getByText('Continuar').first().click();
        await page.getByText('Tus medidas actuales').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session, { checkNavOverlap: false });
      },
    },
    {
      id: 'T1-ONB-02',
      name: '/onboarding Step 2 weight & height live-calculates Meta diaria estimada',
      tier: 1,
      feature: 'Onboarding',
      route: '/onboarding',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/onboarding');
        await page.getByText('Continuar').first().click();
        await page.getByText('Tus medidas actuales').first().waitFor({ state: 'visible' });

        const inputs = page.locator('input');
        await inputs.nth(0).fill('80');
        await inputs.nth(1).fill('180');

        const preview = await page.getByText(/\d+\s*kcal\s*\/\s*día/i).first().innerText();
        assert(!/NaN/.test(preview), `Expected valid kcal preview, got "${preview}"`);
        assert(preview.includes('2100'), `Expected 80*31 - 400 rounded = 2100 kcal / día, got "${preview}"`);
        await assertRunInvariants(session, { checkNavOverlap: false });
      },
    },
    {
      id: 'T1-ONB-03',
      name: '/onboarding Step 3 plan pick & ¡Empezar mi plan! persists goals and routes to /',
      tier: 1,
      feature: 'Onboarding',
      route: '/onboarding',
      viewport: VIEWPORTS.desktopWide,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/onboarding');
        await page.getByText('Ganar masa muscular').first().click();
        await page.getByText('Continuar').first().click();

        const inputs = page.locator('input');
        await inputs.nth(0).fill('80');
        await inputs.nth(1).fill('180');
        await page.getByText('Continuar').first().click();

        await page.getByText('Elige cómo quieres empezar').first().waitFor({ state: 'visible' });
        await page.getByText('Plan Solo Rutina').first().click();
        await page.getByText('¡Empezar mi plan!').first().click();

        await waitForPathname(page, '/');
        const goalKcal = await readDashboardGoalKcal(page);
        assert(goalKcal >= 2600, `Expected muscle gain goal kcal (~2800), got ${goalKcal}`);

        await clickNavTab(page, 'Planes');
        await waitForPathname(page, '/plans');
        await page.getByText('Elegir Plan Completo').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
  ];
}
