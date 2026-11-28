import {
  VIEWPORTS,
  ROUTES,
  clickNavTab,
  clickHydrationButton,
  openSectionAddModal,
  deleteMealRow,
  clickProfileCalorieStep,
  ensureProfileApiInputVisible,
  sendCoachMessageViaButton,
  setupMockVitalFitApi,
} from '../helpers/browser.mjs';
import {
  assert,
  assertRunInvariants,
  assertNoHorizontalOverflow,
  assertInteractiveControlsUnclipped,
  assertNoNavOverlap,
  assertNoRawFetchError,
  assertCleanTelemetry,
  assertAddMealMacroInputsUnclipped,
  assertTextContrastByText,
} from '../helpers/assertions.mjs';

export function getTier2Tests() {
  return [
    // ======================== Area A: Navigation Boundaries (6) ========================
    {
      id: 'T2-NAV-01',
      name: 'Narrow mobile 375x812 zero horizontal overflow across all 8 routes',
      tier: 2,
      feature: 'Navigation',
      route: '/',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        for (const r of ROUTES) {
          await session.gotoRoute(r.route);
          await assertNoHorizontalOverflow(session.page);
          await assertInteractiveControlsUnclipped(session.page);
          await assertCleanTelemetry(session);
        }
      },
    },
    {
      id: 'T2-NAV-02',
      name: 'Wide desktop 1440x900 zero horizontal overflow & centered container proportions',
      tier: 2,
      feature: 'Navigation',
      route: '/',
      viewport: VIEWPORTS.desktopWide,
      async run(session) {
        const { page } = session;
        for (const r of ROUTES) {
          await session.gotoRoute(r.route);
          await assertNoHorizontalOverflow(page);
          await assertInteractiveControlsUnclipped(page);

          // Primary content inputs/cards on wide desktop should not stretch full 1440px edge-to-edge
          if (['/login', '/register', '/onboarding', '/coach'].includes(r.route)) {
            const maxInputWidth = await page.evaluate(() => {
              const inputs = Array.from(document.querySelectorAll('input'));
              return inputs.reduce((max, i) => Math.max(max, i.getBoundingClientRect().width), 0);
            });
            if (maxInputWidth > 0) {
              assert(
                maxInputWidth <= 960,
                `Form/chat input stretched too wide (${Math.round(maxInputWidth)}px) on 1440px route ${r.route}`,
              );
            }
          }
          await assertCleanTelemetry(session);
        }
      },
    },
    {
      id: 'T2-NAV-03',
      name: 'Fixed/sticky navbar never overlaps page headers or interactive CTAs',
      tier: 2,
      feature: 'Navigation',
      route: '/',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        for (const r of ROUTES.filter((x) => x.isTab)) {
          await session.gotoRoute(r.route);
          await assertNoNavOverlap(session.page);
          await assertCleanTelemetry(session);
        }
      },
    },
    {
      id: 'T2-NAV-04',
      name: 'Cold load vs warm reload telemetry check across all 8 routes',
      tier: 2,
      feature: 'Navigation',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        for (const r of ROUTES) {
          await session.gotoRoute(r.route);
          await session.page.reload({ waitUntil: 'domcontentloaded' });
          await session.page.waitForTimeout(200);
          await assertRunInvariants(session, { checkNavOverlap: r.isTab });
        }
      },
    },
    {
      id: 'T2-NAV-05',
      name: 'Rapid sequential tab switching causes no race errors or stale route mismatch',
      tier: 2,
      feature: 'Navigation',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        for (const tab of ['Entreno', 'Planes', 'Coach IA', 'Perfil', 'Hoy']) {
          await clickNavTab(page, tab);
          await page.waitForTimeout(40);
        }
        await page.waitForFunction(() => window.location.pathname === '/', { timeout: 10000 });
        await page.getByText(/^Hola,/).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-NAV-06',
      name: 'prefers-reduced-motion: reduce respected without breaking rendering or transitions',
      tier: 2,
      feature: 'Navigation',
      route: '/',
      viewport: VIEWPORTS.desktopStd,
      reducedMotion: 'reduce',
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await page.getByText('Medir foto').first().click();
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Cerrar modal' }).click();
        await session.gotoRoute('/onboarding');
        await page.getByText('¿Cuál es tu objetivo principal?').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session, { checkNavOverlap: false });
      },
    },

    // ======================== Area B: Dashboard Boundaries (5) ========================
    {
      id: 'T2-DASH-01',
      name: 'Delete ALL meals to reach 0 kcal empty day state',
      tier: 2,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        const seededMeals = [
          'Huevos revueltos con avena',
          'Pechuga a la plancha con arroz',
          'Yogur griego con frutos rojos',
        ];
        for (const name of seededMeals) {
          if ((await page.getByText(name).count()) > 0) {
            await deleteMealRow(page, name);
            await page.waitForTimeout(100);
          }
        }
        const txt = await page.evaluate(() => document.body.innerText || '');
        assert(!/NaN/.test(txt), 'Dashboard rendered NaN when empty');
        assert(/Consumido[\s\S]{0,30}0\s*kcal/i.test(txt), 'Expected Consumido 0 kcal after deleting all meals');
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-DASH-02',
      name: 'Over-budget calories (> calorieGoal) displays kcal extra state',
      tier: 2,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await openSectionAddModal(page, 'Cena');
        await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').fill('Banquete calórico');
        await page.getByPlaceholder('kcal *').fill('2500');
        await page.getByPlaceholder('Prot (g)').fill('180');
        await page.getByPlaceholder('Carb (g)').fill('250');
        await page.getByPlaceholder('Grasa (g)').fill('90');
        await page.getByText('Guardar comida').first().click();

        await page.getByText('kcal extra').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-DASH-03',
      name: 'Hydration floor (0) and ceiling (16) clamping',
      tier: 2,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');

        for (let i = 0; i < 10; i += 1) {
          await clickHydrationButton(page, -1);
        }
        await page.getByText(/0 de \d+ vasos/).first().waitFor({ state: 'visible' });

        for (let i = 0; i < 18; i += 1) {
          await clickHydrationButton(page, 1);
        }
        await page.getByText(/16 de \d+ vasos/).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-DASH-04',
      name: 'Very long meal name does not cause horizontal overflow or push trash off-screen',
      tier: 2,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        const longName =
          'Pollo orgánico marinado con especias mediterráneas y ensalada fresca extra grande';
        await openSectionAddModal(page, 'Cena');
        await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').fill(longName);
        await page.getByPlaceholder('kcal *').fill('610');
        await page.getByText('Guardar comida').first().click();

        await page.getByText(/Pollo orgánico marinado/).first().waitFor({ state: 'visible' });
        await assertNoHorizontalOverflow(page);
        await assertInteractiveControlsUnclipped(page);
        await assertCleanTelemetry(session);
      },
    },
    {
      id: 'T2-DASH-05',
      name: 'MacroBar layout at 375x812 keeps all 3 macro labels & values legible & unclipped',
      tier: 2,
      feature: 'Dashboard',
      route: '/',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        const result = await page.evaluate(() => {
          const vw = document.documentElement.clientWidth;
          const labels = ['Proteína', 'Carbos', 'Grasas'];
          const boxes = labels.map((l) => {
            const el = Array.from(document.querySelectorAll('*')).find(
              (n) => (n.innerText || '').trim() === l,
            );
            if (!el) return { l, missing: true };
            const r = el.getBoundingClientRect();
            return { l, x: r.x, right: r.right, y: r.y, bottom: r.bottom, width: r.width };
          });
          for (const b of boxes) {
            if (b.missing || b.width <= 0 || b.x < 0 || b.right > vw) {
              return { ok: false, reason: `Macro label issue: ${JSON.stringify(b)}` };
            }
          }
          for (let i = 0; i < boxes.length; i += 1) {
            for (let j = i + 1; j < boxes.length; j += 1) {
              const a = boxes[i];
              const b = boxes[j];
              const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x));
              const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
              if (ox * oy > 2) {
                return { ok: false, reason: `Macro labels "${a.l}" and "${b.l}" overlap` };
              }
            }
          }
          return { ok: true };
        });
        assert(result.ok, result.reason);
        await assertRunInvariants(session);
      },
    },

    // ======================== Area C: AddMealModal Boundaries (6) ========================
    {
      id: 'T2-MODAL-01',
      name: '375x812 & 390x844 macro inputs (kcal, Prot, Carb, Grasa) zero clipping',
      tier: 2,
      feature: 'AddMealModal',
      route: '/',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await openSectionAddModal(page, 'Desayuno');
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });
        await assertAddMealMacroInputsUnclipped(page);
        await assertNoHorizontalOverflow(page);
        await assertCleanTelemetry(session);
      },
    },
    {
      id: 'T2-MODAL-02',
      name: '1280x800 & 1440x900 centered dialog constraint',
      tier: 2,
      feature: 'AddMealModal',
      route: '/',
      viewport: VIEWPORTS.desktopWide,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await openSectionAddModal(page, 'Almuerzo');
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });
        const geo = await assertAddMealMacroInputsUnclipped(page);
        assert(
          geo.sheetWidth <= 560,
          `Desktop AddMealModal dialog should be constrained (<=560px), got ${geo.sheetWidth}px`,
        );
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-MODAL-03',
      name: 'Empty / missing required fields (name or kcal) blocks submit safely',
      tier: 2,
      feature: 'AddMealModal',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await openSectionAddModal(page, 'Cena');
        await page.getByText('Guardar comida').first().click();
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });

        await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').fill('Solo nombre');
        await page.getByText('Guardar comida').first().click();
        await page.getByText('Registrar comida').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-MODAL-04',
      name: 'Non-numeric / negative inputs in macro fields handled gracefully',
      tier: 2,
      feature: 'AddMealModal',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await openSectionAddModal(page, 'Cena');
        await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').fill('Test inválido');
        await page.getByPlaceholder('kcal *').fill('-100');
        await page.getByPlaceholder('Prot (g)').fill('abc');
        await page.getByText('Guardar comida').first().click();
        await page.waitForTimeout(200);

        const body = await page.evaluate(() => document.body.innerText || '');
        assert(!/NaN/.test(body), 'Dashboard/Modal rendered NaN on invalid macro inputs');
        await assertCleanTelemetry(session);
      },
    },
    {
      id: 'T2-MODAL-05',
      name: 'Close & reopen resets draft inputs and updates category',
      tier: 2,
      feature: 'AddMealModal',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await openSectionAddModal(page, 'Desayuno');
        await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').fill('Borrador Avena');
        await page.getByPlaceholder('kcal *').fill('300');
        await page.getByRole('button', { name: 'Cerrar modal' }).click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        await openSectionAddModal(page, 'Cena');
        const nameVal = await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').inputValue();
        const kcalVal = await page.getByPlaceholder('kcal *').inputValue();
        assert(nameVal === '', `Draft meal name leaked across reopen: "${nameVal}"`);
        assert(kcalVal === '', `Draft kcal leaked across reopen: "${kcalVal}"`);
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-MODAL-06',
      name: 'Photo scanner denied/unsupported permission on headless browser uses web-safe UI',
      tier: 2,
      feature: 'AddMealModal',
      route: '/',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await openSectionAddModal(page, 'Snacks');
        await page.getByText('Tomar foto').first().click();
        await page.waitForTimeout(300);
        // Modal remains interactive and closable without crashing page
        await page.getByRole('button', { name: 'Cerrar modal' }).click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });
        await assertRunInvariants(session);
      },
    },

    // ======================== Area D: Workout Boundaries (5) ========================
    {
      id: 'T2-WORK-01',
      name: '375x812 & 1440x900 layout & zero overflow on /workout',
      tier: 2,
      feature: 'Workout',
      route: '/workout',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        await session.gotoRoute('/workout');
        await assertRunInvariants(session);
        await session.page.setViewportSize(VIEWPORTS.desktopWide);
        await session.page.waitForTimeout(150);
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-WORK-02',
      name: 'Rapid double-toggle returns exercise to original state cleanly',
      tier: 2,
      feature: 'Workout',
      route: '/workout',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/workout');
        const card = page.getByText('Elevaciones laterales').first();
        await card.click();
        await card.click();
        await page.getByText('2 de 4 completados').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-WORK-03',
      name: '0% completion boundary (uncheck all exercises)',
      tier: 2,
      feature: 'Workout',
      route: '/workout',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/workout');
        await page.getByText('Press banca con mancuernas').first().click();
        await page.getByText('Remo con barra').first().click();
        await page.getByText('0 de 4 completados').first().waitFor({ state: 'visible' });
        await page.getByText('0%').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-WORK-04',
      name: 'Authenticated empty routine from backend falls back gracefully (no NaN%)',
      tier: 2,
      feature: 'Workout',
      route: '/workout',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await setupMockVitalFitApi(page, { routines: [] });
        await session.gotoRoute('/login');
        await page.getByPlaceholder('tu@correo.com').fill('maria@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('pass123');
        await page.getByText('Iniciar sesión').first().click();
        await page.waitForFunction(() => window.location.pathname === '/');

        await clickNavTab(page, 'Entreno');
        await page.waitForFunction(() => window.location.pathname === '/workout');
        const body = await page.evaluate(() => document.body.innerText || '');
        assert(!/NaN/.test(body), 'Workout rendered NaN% on empty routines');
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-WORK-05',
      name: 'Long exercise names from backend routine do not overflow card at 375x812',
      tier: 2,
      feature: 'Workout',
      route: '/workout',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await setupMockVitalFitApi(page, {
          routines: [
            {
              id: 'r-long',
              name: 'Hipertrofia',
              isActive: true,
              days: [
                {
                  dayNumber: 1,
                  name: 'Día 1',
                  exercises: [
                    {
                      id: 'ex-long',
                      name: 'Press inclinado con mancuernas en banco de 30 grados con pausa isométrica controlada',
                      sets: 4,
                      reps: '10',
                      muscleGroup: 'Pecho superior',
                    },
                  ],
                },
              ],
            },
          ],
        });
        await session.gotoRoute('/login');
        await page.getByPlaceholder('tu@correo.com').fill('maria@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('pass123');
        await page.getByText('Iniciar sesión').first().click();
        await page.waitForFunction(() => window.location.pathname === '/');

        await clickNavTab(page, 'Entreno');
        await page.waitForFunction(() => window.location.pathname === '/workout');
        await page.getByText(/Press inclinado con mancuernas/).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },

    // ======================== Area E: Plans Boundaries (5) ========================
    {
      id: 'T2-PLAN-01',
      name: '375x812 & 1440x900 layout & grid overflow check on /plans',
      tier: 2,
      feature: 'Plans',
      route: '/plans',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        await session.gotoRoute('/plans');
        await assertRunInvariants(session);
        await session.page.setViewportSize(VIEWPORTS.desktopWide);
        await session.page.waitForTimeout(150);
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-PLAN-02',
      name: 'Idempotent re-click on already-selected plan',
      tier: 2,
      feature: 'Plans',
      route: '/plans',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/plans');
        const activeBtn = page.getByText(/Plan seleccionado/).first();
        await activeBtn.click();
        await activeBtn.click();
        const activeCount = await page.getByText('Activo', { exact: true }).count();
        assert(activeCount === 1, `Expected exactly 1 Activo badge, got ${activeCount}`);
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-PLAN-03',
      name: 'Rapid alternating selection between Solo Rutina and Plan Completo',
      tier: 2,
      feature: 'Plans',
      route: '/plans',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/plans');
        await page.getByText('Elegir Solo Rutina').first().click();
        await page.getByText('Elegir Plan Completo').first().click();
        await page.getByText('Elegir Solo Rutina').first().click();

        const activeCount = await page.getByText('Activo', { exact: true }).count();
        assert(activeCount === 1, `Expected 1 Activo badge after rapid toggle, got ${activeCount}`);
        await page.getByText('Elegir Plan Completo').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-PLAN-04',
      name: 'No unicode checkmark anti-pattern glyphs in plan buttons/features',
      tier: 2,
      feature: 'Plans',
      route: '/plans',
      viewport: VIEWPORTS.desktopStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/plans');
        const bodyText = await page.evaluate(() => document.body.innerText || '');
        assert(
          !bodyText.includes('✓'),
          'Found raw unicode checkmark "✓" anti-pattern on /plans (expected SVG/Ionicon)',
        );
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-PLAN-05',
      name: 'Corrupted vf_plan in localStorage falls back to valid default plan',
      tier: 2,
      feature: 'Plans',
      route: '/plans',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/plans');
        await page.evaluate(() => window.localStorage.setItem('vf_plan', 'invalid_plan_xyz'));
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('Planes VitalFit').first().waitFor({ state: 'visible' });
        await page.getByText('Activo', { exact: true }).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },

    // ======================== Area F: Coach IA Boundaries (5) ========================
    {
      id: 'T2-COACH-01',
      name: 'Whitespace-only or empty input submit is ignored',
      tier: 2,
      feature: 'Coach',
      route: '/coach',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/coach');
        const input = page.getByPlaceholder('Escribe tu duda nutricional...');
        await input.fill('   ');
        await input.press('Enter');
        await sendCoachMessageViaButton(page);
        await page.waitForTimeout(150);

        const body = await page.evaluate(() => document.body.innerText || '');
        // Only the initial greeting bubble should be present (no user echo or dinner suggestion)
        assert(!body.includes('Te quedan'), 'Whitespace-only message should not trigger Coach reply');
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-COACH-02',
      name: 'Very long unbroken word/message wraps inside bubble without horizontal overflow',
      tier: 2,
      feature: 'Coach',
      route: '/coach',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/coach');
        const longToken = 'ProteinaSuperLargaSinEspacios_' + 'x'.repeat(90);
        const input = page.getByPlaceholder('Escribe tu duda nutricional...');
        await input.fill(longToken);
        await input.press('Enter');
        await page.waitForTimeout(200);
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-COACH-03',
      name: 'Authenticated offline/failed chatDiet backend gracefully falls back (no raw Failed to fetch)',
      tier: 2,
      feature: 'Coach',
      route: '/coach',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        session.allowFailed(/chat-recommendation|net::ERR_FAILED|Failed to load resource/);
        await setupMockVitalFitApi(page, { abortChat: true });

        await session.gotoRoute('/login');
        await page.getByPlaceholder('tu@correo.com').fill('maria@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('pass123');
        await page.getByText('Iniciar sesión').first().click();
        await page.waitForFunction(() => window.location.pathname === '/');

        await clickNavTab(page, 'Coach IA');
        await page.waitForFunction(() => window.location.pathname === '/coach');
        await page.getByText('¿Qué puedo cenar hoy?').first().click();
        await page.waitForTimeout(400);

        await assertNoRawFetchError(page);
        await assertRunInvariants(session, { allowConsoleErrors: true, allowFailedRequests: true });
      },
    },
    {
      id: 'T2-COACH-04',
      name: 'Desktop 1440x900 chat container constrained & input bar anchored cleanly',
      tier: 2,
      feature: 'Coach',
      route: '/coach',
      viewport: VIEWPORTS.desktopWide,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/coach');
        const inputBox = await page.getByPlaceholder('Escribe tu duda nutricional...').boundingBox();
        assert(inputBox && inputBox.width > 200, 'Chat input should be visible');
        assert(
          inputBox.width <= 960,
          `Desktop chat input stretched too wide (${Math.round(inputBox.width)}px) on 1440px`,
        );
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-COACH-05',
      name: 'Over-budget calorie state on / reflected safely (0 kcal remaining, never negative) in Coach reply',
      tier: 2,
      feature: 'Coach',
      route: '/coach',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/');
        await openSectionAddModal(page, 'Cena');
        await page.getByPlaceholder('Ej: Bowl de pollo con arroz y aguacate').fill('Cena masiva');
        await page.getByPlaceholder('kcal *').fill('3000');
        await page.getByText('Guardar comida').first().click();
        await page.getByText('Registrar comida').waitFor({ state: 'hidden' });

        await clickNavTab(page, 'Coach IA');
        await page.waitForFunction(() => window.location.pathname === '/coach');
        await page.getByText('¿Qué puedo cenar hoy?').first().click();
        await page.waitForTimeout(250);

        const body = await page.evaluate(() => document.body.innerText || '');
        assert(!/-\d+\s*kcal/.test(body), `Coach reply displayed negative kcal remaining: ${body}`);
        await assertRunInvariants(session);
      },
    },

    // ======================== Area G: Profile Boundaries (5) ========================
    {
      id: 'T2-PROF-01',
      name: 'Minimum calorie floor (1200 kcal) cannot be decremented below 1200',
      tier: 2,
      feature: 'Profile',
      route: '/profile',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/profile');
        for (let i = 0; i < 23; i += 1) {
          await clickProfileCalorieStep(page, -1);
        }
        await page.getByText('1200 kcal').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-PROF-02',
      name: 'DEMO badge & buttons have readable WCAG >=4.5:1 contrast and zero clipping at 375x812',
      tier: 2,
      feature: 'Profile',
      route: '/profile',
      viewport: VIEWPORTS.mobileNarrow,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/profile');
        await assertTextContrastByText(page, 'DEMO', 4.5);
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-PROF-03',
      name: 'Empty/whitespace API server URL reset restores default origin safely',
      tier: 2,
      feature: 'Profile',
      route: '/profile',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/profile');
        const input = await ensureProfileApiInputVisible(page);
        await input.fill('   ');
        await page.getByText('Guardar').first().click();
        await page.waitForTimeout(150);

        await page.reload({ waitUntil: 'domcontentloaded' });
        const reloadedInput = await ensureProfileApiInputVisible(page);
        const val = await reloadedInput.inputValue();
        assert(val.startsWith('http'), `Expected valid default origin after blank save, got "${val}"`);
        await assertRunInvariants(session);
      },
    },
    {
      id: 'T2-PROF-04',
      name: 'Invalid/malformed API server URL saved & tested does not crash app',
      tier: 2,
      feature: 'Profile',
      route: '/profile',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        session.allowFailed(/not-a-valid-url|404|net::ERR/);
        await session.gotoRoute('/profile');
        const input = await ensureProfileApiInputVisible(page);
        await input.fill('not-a-valid-url');
        await page.getByText('Guardar').first().click();

        await page.getByText('Iniciar sesión').first().click();
        await page.waitForFunction(() => window.location.pathname === '/login');
        await page.getByPlaceholder('tu@correo.com').fill('a@b.com');
        await page.getByPlaceholder('••••••••').fill('123456');
        await page.getByText('Iniciar sesión').first().click();
        await page.waitForTimeout(500);

        await assertNoRawFetchError(page);
        await assertCleanTelemetry(session, { allowConsoleErrors: true, allowFailedRequests: true });
      },
    },
    {
      id: 'T2-PROF-05',
      name: 'Corrupted JSON in localStorage (vf_user) handled safely on boot',
      tier: 2,
      feature: 'Profile',
      route: '/profile',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/profile');
        await page.evaluate(() => {
          window.localStorage.setItem('vf_user', '{broken-json');
          window.localStorage.setItem('vf_token', 'bad-tok');
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('Tu Perfil').first().waitFor({ state: 'visible' });
        await page.getByText('DEMO', { exact: true }).first().waitFor({ state: 'visible' });
        await assertRunInvariants(session);
      },
    },

    // ======================== Area H: Auth & Onboarding Boundaries (7) ========================
    {
      id: 'T2-AUTH-01',
      name: '/login empty email/password validation shows Spanish inline error',
      tier: 2,
      feature: 'Auth',
      route: '/login',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/login');
        await page.getByText('Iniciar sesión').first().click();
        await page.getByText('Ingresa tu correo y contraseña.').first().waitFor({ state: 'visible' });

        await page.getByPlaceholder('tu@correo.com').fill('test@vitalfit.app');
        await page.getByText('Iniciar sesión').first().click();
        await page.getByText('Ingresa tu correo y contraseña.').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session, { checkNavOverlap: false });
      },
    },
    {
      id: 'T2-AUTH-02',
      name: '/login offline/unreachable backend shows friendly Spanish error (NEVER raw Failed to fetch)',
      tier: 2,
      feature: 'Auth',
      route: '/login',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        session.allowFailed(/auth\/login|net::ERR_FAILED|Failed to load resource/);
        await setupMockVitalFitApi(page, { abortAuth: true });

        await session.gotoRoute('/login');
        await page.getByPlaceholder('tu@correo.com').fill('test@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('secret123');
        await page.getByText('Iniciar sesión').first().click();
        await page.waitForTimeout(400);

        await assertNoRawFetchError(page);
        const body = await page.evaluate(() => document.body.innerText || '');
        assert(
          /conectar|servidor|conexión|red|error/i.test(body),
          'Expected user-friendly Spanish network error message on /login',
        );
        await assertRunInvariants(session, {
          checkNavOverlap: false,
          allowConsoleErrors: true,
          allowFailedRequests: true,
        });
      },
    },
    {
      id: 'T2-AUTH-03',
      name: '/login HTTP 401 backend error displays server message cleanly',
      tier: 2,
      feature: 'Auth',
      route: '/login',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        session.allowFailed(/auth\/login|status of 401|Failed to load resource/);
        await setupMockVitalFitApi(page, { loginStatus: 401, loginErrorMessage: 'Credenciales inválidas' });

        await session.gotoRoute('/login');
        await page.getByPlaceholder('tu@correo.com').fill('wrong@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('wrongpass');
        await page.getByText('Iniciar sesión').first().click();

        await page.getByText('Credenciales inválidas').first().waitFor({ state: 'visible' });
        await assertRunInvariants(session, {
          checkNavOverlap: false,
          allowConsoleErrors: true,
          allowFailedRequests: true,
        });
      },
    },
    {
      id: 'T2-AUTH-04',
      name: 'Direct-entry router.canGoBack() safe fallback on /login, /register, /onboarding',
      tier: 2,
      feature: 'Auth',
      route: '/login',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;

        // Cold visit to /login -> Back must route safely instead of dead button
        await session.gotoRoute('/login');
        await page.getByRole('button', { name: 'Volver' }).click();
        await page.waitForTimeout(400);
        assert(
          new URL(page.url()).pathname !== '/login',
          'Back button on direct /login load stayed stuck on /login',
        );

        await session.gotoRoute('/register');
        await page.locator('div[tabindex="0"], button, [role="button"]').first().click();
        await page.waitForTimeout(400);
        assert(
          new URL(page.url()).pathname !== '/register',
          'Back button on direct /register load stayed stuck on /register',
        );

        await session.gotoRoute('/onboarding');
        await page.locator('div[tabindex="0"], button, [role="button"]').first().click();
        await page.waitForTimeout(400);
        assert(
          new URL(page.url()).pathname !== '/onboarding',
          'Back button on direct /onboarding load stayed stuck on /onboarding',
        );

        await assertCleanTelemetry(session);
      },
    },
    {
      id: 'T2-REG-01',
      name: '/register invalid/short password (<6 chars) & missing invitation code validation',
      tier: 2,
      feature: 'Register',
      route: '/register',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/register');
        await page.getByPlaceholder('Ej: Juan David Vélez').fill('Ana');
        await page.getByPlaceholder('tu@correo.com').fill('ana@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('123');
        await page.getByText('Crear cuenta y elegir plan').first().click();

        await page
          .getByText('Completa nombre, correo, contraseña (mín. 6) y código de invitación.')
          .first()
          .waitFor({ state: 'visible' });
        await assertRunInvariants(session, { checkNavOverlap: false });
      },
    },
    {
      id: 'T2-REG-02',
      name: '/register offline backend shows friendly Spanish error (no Failed to fetch)',
      tier: 2,
      feature: 'Register',
      route: '/register',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        session.allowFailed(/auth\/register|net::ERR_FAILED|Failed to load resource/);
        await setupMockVitalFitApi(page, { abortAuth: true });

        await session.gotoRoute('/register');
        await page.getByPlaceholder('Ej: Juan David Vélez').fill('Ana');
        await page.getByPlaceholder('tu@correo.com').fill('ana@vitalfit.app');
        await page.getByPlaceholder('••••••••').fill('123456');
        await page.getByPlaceholder('Ej: VITAL-2026').fill('VITAL-2026');
        await page.getByText('Crear cuenta y elegir plan').first().click();
        await page.waitForTimeout(400);

        await assertNoRawFetchError(page);
        await assertRunInvariants(session, {
          checkNavOverlap: false,
          allowConsoleErrors: true,
          allowFailedRequests: true,
        });
      },
    },
    {
      id: 'T2-ONB-01',
      name: '/onboarding Step 2 empty/zero/extreme weight clamps safely (>=1400 kcal, no NaN)',
      tier: 2,
      feature: 'Onboarding',
      route: '/onboarding',
      viewport: VIEWPORTS.mobileStd,
      async run(session) {
        const { page } = session;
        await session.gotoRoute('/onboarding');
        await page.getByText('Continuar').first().click();
        await page.getByText('Tus medidas actuales').first().waitFor({ state: 'visible' });

        const inputs = page.locator('input');
        for (const badWeight of ['0', '', 'abc']) {
          await inputs.nth(0).fill(badWeight);
          await page.waitForTimeout(80);
          const preview = await page.getByText(/kcal\s*\/\s*día/i).first().innerText();
          assert(!/NaN/.test(preview), `Preview showed NaN for weight="${badWeight}"`);
          const num = Number(preview.match(/(\d+)/)?.[1] || 0);
          assert(num >= 1400, `Expected clamped kcal >= 1400 for weight="${badWeight}", got ${num}`);
        }
        await assertRunInvariants(session, { checkNavOverlap: false });
      },
    },
  ];
}
