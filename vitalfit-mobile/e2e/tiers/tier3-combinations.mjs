import {
  VIEWPORTS,
  clickNavTab,
  clickHydrationButton,
  openSectionAddModal,
  deleteMealRow,
  clickProfileCalorieStep,
  ensureProfileApiInputVisible,
  setupMockVitalFitApi,
  waitForPathname,
} from '../helpers/browser.mjs';
import {
  assert,
  assertRunInvariants,
  assertNoRawFetchError,
} from '../helpers/assertions.mjs';

async function readConsumedKcal(page) {
  const txt = await page.evaluate(() => document.body.innerText || '');
  const m = txt.match(/Consumido[\s\S]{0,40}?(\d+)\s*kcal/i);
  assert(m, 'Missing Consumido kcal on Dashboard');
  return Number(m[1]);
}

async function readGoalKcal(page) {
  const txt = await page.evaluate(() => document.body.innerText || '');
  const m = txt.match(/Meta diaria[\s\S]{0,40}?(\d+)\s*kcal/i);
  assert(m, 'Missing Meta diaria kcal on Dashboard');
  return Number(m[1]);
}

export function getTier3Tests() {
  return [
    {
      id: 'T3-COMB-01',
      name: 'AddMealModal -> / Totals -> Reload Persistence',
      tier: 3,
      feature: 'Dashboard+Modal',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        const initialKcal = await readConsumedKcal(page);

        // Add preset (+490 kcal)
        await openSectionAddModal(page, 'Cena');
        await page.getByText('Salmón con quinoa y vegetales').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        // Add custom meal (+250 kcal)
        await openSectionAddModal(page, 'Snacks');
        await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').fill('Batido post entreno');
        await page.getByPlaceholder('kcal *').fill('250');
        await page.getByPlaceholder('Prot (g)').fill('30');
        await page.getByPlaceholder('Carb (g)').fill('20');
        await page.getByPlaceholder('Grasa (g)').fill('5');
        await page.getByText('Guardar comida').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        const beforeReload = await readConsumedKcal(page);
        assert(
          beforeReload === initialKcal + 740,
          `Expected ${initialKcal + 740} kcal before reload, got ${beforeReload}`,
        );

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('Salmón con quinoa y vegetales').first().waitFor({ state: 'visible' });
        await page.getByText('Batido post entreno').first().waitFor({ state: 'visible' });
        const afterReload = await readConsumedKcal(page);
        assert(
          afterReload === initialKcal + 740,
          `Expected ${initialKcal + 740} kcal after reload, got ${afterReload}`,
        );
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T3-COMB-02',
      name: '/ Water & Meal Delete -> Totals -> Reload Persistence',
      tier: 3,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        const initialKcal = await readConsumedKcal(page);

        await clickHydrationButton(page, 1);
        await clickHydrationButton(page, 1);
        await page.getByText('7 de 8 vasos hoy').first().waitFor({ state: 'visible' });

        await deleteMealRow(page, 'Huevos revueltos con avena');
        await page.waitForTimeout(150);

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('7 de 8 vasos hoy').first().waitFor({ state: 'visible' });
        assert(
          (await page.getByText('Huevos revueltos con avena').count()) === 0,
          'Deleted meal reappeared after reload',
        );
        const afterReloadKcal = await readConsumedKcal(page);
        assert(
          afterReloadKcal === initialKcal - 410,
          `Expected ${initialKcal - 410} kcal after reload, got ${afterReloadKcal}`,
        );
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T3-COMB-03',
      name: '/onboarding -> / + /plans + /profile -> Reload Persistence',
      tier: 3,
      feature: 'Onboarding+Profile+Plans',
      route: '/onboarding',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/onboarding');
        await page.getByText('Ganar masa muscular').first().click();
        await page.getByText('Continuar').first().click();

        const inputs = page.locator('input');
        await inputs.nth(0).fill('82');
        await inputs.nth(1).fill('180');
        await page.getByText('Continuar').first().click();

        await page.getByText('Plan Solo Rutina').first().click();
        await page.getByText('¡Empezar mi plan!').first().click();
        await waitForPathname(page, '/');

        const homeGoal = await readGoalKcal(page);
        assert(homeGoal >= 2700, `Expected muscle gain goal >= 2700 kcal, got ${homeGoal}`);

        await clickNavTab(page, 'Planes');
        await waitForPathname(page, '/plans');
        await page.getByText('Elegir Plan Completo').first().waitFor({ state: 'visible' });

        await clickNavTab(page, 'Perfil');
        await waitForPathname(page, '/profile');
        await page.getByText(`${homeGoal} kcal`).first().waitFor({ state: 'visible' });

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText(`${homeGoal} kcal`).first().waitFor({ state: 'visible' });
        await page.getByText(/Solo Rutina/).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T3-COMB-04',
      name: '/plans Switch -> /profile -> /onboarding Step 3 Preselect',
      tier: 3,
      feature: 'Plans+Profile+Onboarding',
      route: '/plans',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/plans');
        await page.getByText('Elegir Solo Rutina').first().click();

        await clickNavTab(page, 'Perfil');
        await waitForPathname(page, '/profile');
        await page.getByText(/Solo Rutina/).first().waitFor({ state: 'visible' });

        await page.getByText('Recalcular objetivo con Onboarding').first().click();
        await waitForPathname(page, '/onboarding');
        await page.getByText('Continuar').first().click();
        await page.getByText('Continuar').first().click();
        await page.getByText('Elige cómo quieres empezar').first().waitFor({ state: 'visible' });

        await page.reload({ waitUntil: 'domcontentloaded' });
        await session.gotoRoute('/profile');
        await page.getByText(/Solo Rutina/).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T3-COMB-05',
      name: '/profile Calorie Adjuster -> / Ring/MacroBars -> Reload',
      tier: 3,
      feature: 'Profile+Dashboard',
      route: '/profile',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/profile');
        for (let i = 0; i < 4; i += 1) {
          await clickProfileCalorieStep(page, 1);
        }
        await page.getByText('2350 kcal').first().waitFor({ state: 'visible' });

        await clickNavTab(page, 'Hoy');
        await waitForPathname(page, '/');
        assert((await readGoalKcal(page)) === 2350, 'Dashboard Meta diaria should reflect +200 kcal');

        await page.reload({ waitUntil: 'domcontentloaded' });
        assert((await readGoalKcal(page)) === 2350, 'Updated calorie goal should persist after reload');
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T3-COMB-06',
      name: '/ Logged Meals -> /coach Context-Aware Reply',
      tier: 3,
      feature: 'Dashboard+Coach',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await openSectionAddModal(page, 'Cena');
        await page.getByText('Pechuga a la plancha con arroz y brócoli').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        await clickNavTab(page, 'Coach IA');
        await waitForPathname(page, '/coach');
        await page.getByText('¿Cómo voy con mi proteína?').first().click();
        await page.waitForTimeout(200);
        await page.getByText('¿Qué puedo cenar hoy?').first().click();
        await page.waitForTimeout(200);

        const body = await page.evaluate(() => document.body.innerText || '');
        assert(body.includes('proteína') && body.includes('kcal'), 'Coach should reply with protein & kcal context');
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T3-COMB-07',
      name: '/profile -> /login -> Demo Mode -> / Clean State',
      tier: 3,
      feature: 'Profile+Login+Demo',
      route: '/profile',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        await setupMockVitalFitApi(page, {
          user: { id: 'u-carlos', name: 'Carlos', email: 'carlos@vitalfit.app', role: 'CLIENT' },
        });
        await session.gotoRoute('/profile');
        await page.getByText('Iniciar sesión').first().click();
        await waitForPathname(page, '/login');
        await page.getByPlaceholder('tu@correo.com').fill('carlos@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('pass123');
        await page.getByText('Iniciar sesión').first().click();
        await waitForPathname(page, '/');

        await clickNavTab(page, 'Perfil');
        await waitForPathname(page, '/profile');
        await page.getByText('CONECTADO', { exact: true }).first().waitFor({ state: 'visible' });
        await page.getByText('Cerrar sesión').first().click();

        await page.getByText('DEMO', { exact: true }).first().waitFor({ state: 'visible' });
        await clickNavTab(page, 'Hoy');
        await waitForPathname(page, '/');
        await page.getByText(/^Hola, Atleta/i).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T3-COMB-08',
      name: '/profile API URL Config -> /login Request Target Verification',
      tier: 3,
      feature: 'Profile+Login',
      route: '/profile',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        session.allowFailed(/127\.0\.0\.1:59998|net::ERR_FAILED|Failed to load resource/);

        const seenUrls = [];
        await page.route('http://127.0.0.1:59998/**', async (route) => {
          seenUrls.push(route.request().url());
          await route.abort('failed');
        });

        await session.gotoRoute('/profile');
        const input = await ensureProfileApiInputVisible(page);
        await input.fill('http://127.0.0.1:59998');
        await page.getByText('Guardar').first().click();

        await page.getByText('Iniciar sesión').first().click();
        await waitForPathname(page, '/login');
        await page.getByPlaceholder('tu@correo.com').fill('probe@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('pass123');
        await page.getByText('Iniciar sesión').first().click();
        await page.waitForTimeout(400);

        assert(
          seenUrls.some((u) => u.includes('127.0.0.1:59998/api/v1/auth/login')),
          `Expected POST to configured API URL, saw: ${JSON.stringify(seenUrls)}`,
        );
        await assertNoRawFetchError(page);
        await assertRunInvariants(session, {
          checkNavOverlap: false,
          allowConsoleErrors: true,
          allowFailedRequests: true,
        });
      },
    },
    {
      id: 'T3-COMB-09',
      name: '/workout Completion + / Nutrition in Same Session -> Reload',
      tier: 3,
      feature: 'Workout+Dashboard',
      route: '/workout',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/workout');
        await page.getByText('Elevaciones laterales').first().click();
        await page.getByText('Plancha abdominal').first().click();
        await page.getByText('100%').first().waitFor({ state: 'visible' });

        await clickNavTab(page, 'Hoy');
        await waitForPathname(page, '/');
        await openSectionAddModal(page, 'Cena');
        await page.getByText('Salmón con quinoa y vegetales').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('Salmón con quinoa y vegetales').first().waitFor({ state: 'visible' });

        await clickNavTab(page, 'Entreno');
        await waitForPathname(page, '/workout');
        await page.getByText('100%').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T3-COMB-10',
      name: 'Viewport Transition (Mobile 375x812 -> Desktop 1440x900) Continuity',
      tier: 3,
      feature: 'Navigation+Responsive',
      route: '/',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await openSectionAddModal(page, 'Cena');
        await page.getByText('Salmón con quinoa y vegetales').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        await clickNavTab(page, 'Planes');
        await waitForPathname(page, '/plans');
        await page.getByText('Elegir Solo Rutina').first().click();

        await page.setViewportSize(VIEWPORTS.desktopWide);
        await page.waitForTimeout(200);
        await assertRunInvariants(session);

        await clickNavTab(page, 'Hoy');
        await waitForPathname(page, '/');
        await page.getByText('Salmón con quinoa y vegetales').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);

        await clickNavTab(page, 'Coach IA');
        await waitForPathname(page, '/coach');
        await assertRunInvariants(session);
      },
    },
  ];
}
