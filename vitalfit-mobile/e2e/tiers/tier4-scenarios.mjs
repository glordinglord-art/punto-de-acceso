import {
  VIEWPORTS,
  clickNavTab,
  clickHydrationButton,
  openSectionAddModal,
  deleteMealRow,
  clickProfileCalorieStep,
  setupMockVitalFitApi,
  waitForPathname,
} from '../helpers/browser.mjs';
import {
  assert,
  assertRunInvariants,
  assertAllVisibleImagesLoaded,
  assertAddMealMacroInputsUnclipped,
  assertNoRawFetchError,
  assertCleanTelemetry,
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

export function getTier4Tests() {
  return [
    {
      id: 'T4-E2E-01',
      name: 'First-Time User Full Daily Journey (Onboarding -> Meals -> Water -> Workout -> Coach -> Profile -> Reload)',
      tier: 4,
      feature: 'E2E-DailyJourney',
      route: '/onboarding',
      viewport: VIEWPORTS.mobileStd,
      async run(session, { outDir } = {}) {
        const { page } = session;

        // 1. Onboarding 3 steps
        await session.gotoRoute('/onboarding');
        await page.getByText('Perder grasa').first().click();
        await page.getByText('Continuar').first().click();

        const inputs = page.locator('input');
        await inputs.nth(0).fill('75');
        await inputs.nth(1).fill('175');
        await page.getByText('Continuar').first().click();

        await page.getByText('Plan Completo · Semipersonalizado').first().click();
        await page.getByText('¡Empezar mi plan!').first().click();
        await waitForPathname(page, '/');

        const computedGoal = await readGoalKcal(page);
        assert(computedGoal >= 1800 && computedGoal <= 2100, `Unexpected computed goal: ${computedGoal}`);

        // 2. Log preset meal + manual meal
        await openSectionAddModal(page, 'Desayuno');
        await assertAllVisibleImagesLoaded(page, { requireAtLeastOne: true });
        await page.getByText('Huevos revueltos con avena y berries').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        await openSectionAddModal(page, 'Cena');
        await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').fill('Ensalada atún');
        await page.getByPlaceholder('kcal *').fill('390');
        await page.getByPlaceholder('Prot (g)').fill('35');
        await page.getByPlaceholder('Carb (g)').fill('18');
        await page.getByPlaceholder('Grasa (g)').fill('16');
        await page.getByText('Guardar comida').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        // 3. Add 2 glasses of water
        await clickHydrationButton(page, 1);
        await clickHydrationButton(page, 1);
        await page.getByText('7 de 8 vasos hoy').first().waitFor({ state: 'visible' });

        if (outDir) {
          await session.screenshot(outDir, 'T4-E2E-01_dashboard.png');
        }

        // 4. Workout progress
        await clickNavTab(page, 'Entreno');
        await waitForPathname(page, '/workout');
        await page.getByText('Elevaciones laterales').first().click();
        await page.getByText('Plancha abdominal').first().click();
        await page.getByText('4 de 4 completados').first().waitFor({ state: 'visible' });

        // 5. Coach IA
        await clickNavTab(page, 'Coach IA');
        await waitForPathname(page, '/coach');
        await page.getByText('¿Qué puedo cenar hoy?').first().click();
        await page.waitForTimeout(200);

        // 6. Profile + Reload persistence
        await clickNavTab(page, 'Perfil');
        await waitForPathname(page, '/profile');
        await page.getByText(`${computedGoal} kcal`).first().waitFor({ state: 'visible' });

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText(`${computedGoal} kcal`).first().waitFor({ state: 'visible' });

        await clickNavTab(page, 'Hoy');
        await waitForPathname(page, '/');
        await page.getByText('Ensalada atún').first().waitFor({ state: 'visible' });
        await page.getByText('7 de 8 vasos hoy').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T4-E2E-02',
      name: 'Mobile Narrow (375x812) Fitia Full-App Walkthrough',
      tier: 4,
      feature: 'E2E-MobileNarrow',
      route: '/',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await assertRunInvariants(session);

        // Check week strip pills
        for (const d of ['Lun', 'Mié', 'Vie']) {
          await page.getByText(d, { exact: true }).first().click();
          await page.waitForTimeout(80);
        }

        // Open AddMealModal, assert 4 macro inputs zero clipping/overlap, fill & save
        await openSectionAddModal(page, 'Cena');
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });
        await assertAddMealMacroInputsUnclipped(page);

        await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').fill('Bowl 375px');
        await page.getByPlaceholder('kcal *').fill('430');
        await page.getByPlaceholder('Prot (g)').fill('34');
        await page.getByPlaceholder('Carb (g)').fill('42');
        await page.getByPlaceholder('Grasa (g)').fill('12');
        await page.getByText('Guardar comida').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        // Walk all 5 tabs at 375x812
        for (const tab of ['Entreno', 'Planes', 'Coach IA', 'Perfil', 'Hoy']) {
          await clickNavTab(page, tab);
          await page.waitForTimeout(150);
          await assertRunInvariants(session);
        }
      },
    },
    {
      id: 'T4-E2E-03',
      name: 'Desktop Wide (1440x900) Full-App Productivity Walkthrough',
      tier: 4,
      feature: 'E2E-DesktopWide',
      route: '/',
      viewport: VIEWPORTS.desktopWide,
      async run(session, { outDir } = {}) {
        const { page } = session;
        await session.gotoRoute('/');
        await assertRunInvariants(session);

        // Open centered AddMealModal & add preset
        await openSectionAddModal(page, 'Cena');
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });
        const geo = await assertAddMealMacroInputsUnclipped(page);
        assert(geo.sheetWidth <= 560, `Desktop modal sheet too wide: ${geo.sheetWidth}px`);
        await assertAllVisibleImagesLoaded(page, { requireAtLeastOne: true });
        await page.getByText('Salmón con quinoa y vegetales').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        // Plans
        await clickNavTab(page, 'Planes');
        await waitForPathname(page, '/plans');
        await page.getByText('Elegir Solo Rutina').first().click();
        await assertRunInvariants(session);

        // Coach IA
        await clickNavTab(page, 'Coach IA');
        await waitForPathname(page, '/coach');
        const input = page.getByPlaceholder('Escribe tu duda nutricional...');
        await input.fill('¿Cuánto déficit tengo hoy?');
        await input.press('Enter');
        await page.getByText('¿Cuánto déficit tengo hoy?').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);

        // Profile
        await clickNavTab(page, 'Perfil');
        await waitForPathname(page, '/profile');
        await clickProfileCalorieStep(page, 1);
        await page.getByText('2200 kcal').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);

        // Login hero
        await page.getByText('Iniciar sesión').first().click();
        await waitForPathname(page, '/login');
        await assertAllVisibleImagesLoaded(page, { requireAtLeastOne: true });
        await assertRunInvariants(session, { checkNavOverlap: false });

        if (outDir) {
          await session.screenshot(outDir, 'T4-E2E-03_login_desktop.png');
        }
      },
    },
    {
      id: 'T4-E2E-04',
      name: 'Auth Failure, Offline Backend & Recovery to Demo Mode',
      tier: 4,
      feature: 'E2E-AuthRecovery',
      route: '/profile',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        session.allowFailed(/auth\/login|net::ERR_FAILED|Failed to load resource/);
        await setupMockVitalFitApi(page, { abortAuth: true });

        await session.gotoRoute('/profile');
        await page.getByText('Iniciar sesión').first().click();
        await waitForPathname(page, '/login');

        // Empty validation
        await page.getByText('Iniciar sesión').first().click();
        await page.getByText('Ingresa tu correo y contraseña.').first().waitFor({ state: 'visible' });

        // Offline error
        await page.getByPlaceholder('tu@correo.com').fill('offline@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('secret123');
        await page.getByText('Iniciar sesión').first().click();
        await page.waitForTimeout(350);
        await assertNoRawFetchError(page);

        // Navigate to /register and check password validation
        await page.getByText('¿Eres nuevo? Crea tu cuenta').first().click();
        await waitForPathname(page, '/register');
        await page.getByPlaceholder('Ej: Juan David Vélez').fill('Usuario');
        await page.getByPlaceholder('tu@correo.com').fill('user@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('12');
        await page.getByText('Crear cuenta y elegir plan').first().click();
        await page
          .getByText('Completa nombre, correo, contraseña (mín. 6) y código de invitación.')
          .first()
          .waitFor({ state: 'visible' });

        // Back to login -> Demo recovery
        await page.getByText('¿Ya tienes cuenta? Inicia sesión').first().click();
        await waitForPathname(page, '/login');
        await page.getByText('Explorar en Modo Demo').first().click();
        await waitForPathname(page, '/');
        await page.getByText(/^Hola,/).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session, { allowConsoleErrors: true, allowFailedRequests: true });
      },
    },
    {
      id: 'T4-E2E-05',
      name: 'Direct Deep-Link & History-Safe Back Navigation',
      tier: 4,
      feature: 'E2E-DeepLink',
      route: '/login',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;

        for (const authRoute of ['/login', '/register', '/onboarding']) {
          await session.gotoRoute(authRoute);
          assert(
            new URL(page.url()).pathname === authRoute,
            `Cold deep-link to ${authRoute} redirected to ${new URL(page.url()).pathname}`,
          );
          if (authRoute === '/login') {
            await page.getByRole('button', { name: 'Volver' }).click();
          } else {
            await page.locator('div[tabindex="0"], button, [role="button"]').first().click();
          }
          await page.waitForTimeout(350);
          assert(
            new URL(page.url()).pathname !== authRoute,
            `Back button on cold ${authRoute} did not fall back safely`,
          );
        }

        for (const tabRoute of ['/workout', '/plans', '/coach', '/profile', '/']) {
          await session.gotoRoute(tabRoute);
          assert(
            new URL(page.url()).pathname === tabRoute,
            `Cold deep-link to ${tabRoute} redirected to ${new URL(page.url()).pathname}`,
          );
          await assertRunInvariants(session);
        }
        await assertCleanTelemetry(session);
      },
    },
    {
      id: 'T4-E2E-06',
      name: 'Calorie Over-Budget & Macro Rebalance Journey',
      tier: 4,
      feature: 'E2E-OverBudget',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');

        // Add large meal to exceed 2150 kcal
        await openSectionAddModal(page, 'Cena');
        await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').fill('Pizza familiar');
        await page.getByPlaceholder('kcal *').fill('1600');
        await page.getByPlaceholder('Prot (g)').fill('60');
        await page.getByPlaceholder('Carb (g)').fill('180');
        await page.getByPlaceholder('Grasa (g)').fill('70');
        await page.getByText('Guardar comida').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        await page.getByText('kcal extra').first().waitFor({ state: 'visible' });

        // Delete meal to return under budget
        await deleteMealRow(page, 'Pizza familiar');
        await page.getByText('kcal restantes').first().waitFor({ state: 'visible' });

        // Increase calorie goal by +250 on Profile
        await clickNavTab(page, 'Perfil');
        await waitForPathname(page, '/profile');
        for (let i = 0; i < 5; i += 1) {
          await clickProfileCalorieStep(page, 1);
        }
        await page.getByText('2400 kcal').first().waitFor({ state: 'visible' });

        await clickNavTab(page, 'Hoy');
        await waitForPathname(page, '/');
        assert((await readGoalKcal(page)) === 2400, 'Expected 2400 kcal goal on Dashboard');

        await clickNavTab(page, 'Coach IA');
        await waitForPathname(page, '/coach');
        await page.getByText('¿Qué puedo cenar hoy?').first().click();
        await page.waitForTimeout(200);

        await page.reload({ waitUntil: 'domcontentloaded' });
        await clickNavTab(page, 'Hoy');
        await waitForPathname(page, '/');
        assert((await readGoalKcal(page)) === 2400, 'Expected persisted 2400 kcal goal after reload');
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T4-E2E-07',
      name: 'Authenticated User Session Lifecycle (Mocked API)',
      tier: 4,
      feature: 'E2E-AuthLifecycle',
      route: '/login',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        await setupMockVitalFitApi(page, {
          user: {
            id: 'u-maria',
            name: 'María Gómez',
            email: 'maria@vitalfit.app',
            role: 'CLIENT',
            targetCalories: 2000,
            targetProtein: 145,
            targetCarbs: 210,
            targetFats: 64,
          },
          chatReply: 'Como estás conectada, te sugiero 180g de salmón con espárragos.',
        });

        await session.gotoRoute('/login');
        await page.getByPlaceholder('tu@correo.com').fill('maria@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('maria2026');
        await page.getByText('Iniciar sesión').first().click();
        await waitForPathname(page, '/');

        await page.getByText(/Hola, María/i).first().waitFor({ state: 'visible' });
        const initialConsumed = await readConsumedKcal(page);
        assert(initialConsumed === 540, `Expected API meal 540 kcal (m.fat ?? m.fats), got ${initialConsumed}`);

        // Add & delete meal via API mock
        await openSectionAddModal(page, 'Cena');
        await page.getByText('Salmón con quinoa y vegetales').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });
        await page.getByText('Salmón con quinoa y vegetales').first().waitFor({ state: 'visible' });
        await deleteMealRow(page, 'Salmón con quinoa y vegetales');
        await page.waitForTimeout(200);

        // Workout
        await clickNavTab(page, 'Entreno');
        await waitForPathname(page, '/workout');
        await page.getByText('Press militar con mancuernas').first().click();
        await page.getByText('1 de 2 completados').first().waitFor({ state: 'visible' });

        // Coach IA via mocked chatDiet
        await clickNavTab(page, 'Coach IA');
        await waitForPathname(page, '/coach');
        await page.getByText('¿Qué puedo cenar hoy?').first().click();
        await page.getByText(/salmón con espárragos/i).first().waitFor({ state: 'visible' });

        // Reload & verify session rehydration + logout
        await clickNavTab(page, 'Perfil');
        await waitForPathname(page, '/profile');
        await page.getByText('CONECTADO', { exact: true }).first().waitFor({ state: 'visible' });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('CONECTADO', { exact: true }).first().waitFor({ state: 'visible' });

        await page.getByText('Cerrar sesión').first().click();
        await page.getByText('DEMO', { exact: true }).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
  ];
}
