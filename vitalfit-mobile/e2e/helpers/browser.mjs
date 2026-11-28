import fs from 'node:fs';
import path from 'node:path';

export const VIEWPORTS = {
  mobileNarrow: { width: 375, height: 812, label: '375x812' },
  mobileStd: { width: 390, height: 844, label: '390x844' },
  desktopStd: { width: 1280, height: 800, label: '1280x800' },
  desktopWide: { width: 1440, height: 900, label: '1440x900' },
};

export const ROUTES = [
  { route: '/', slug: 'home', label: 'Hoy', isTab: true },
  { route: '/workout', slug: 'workout', label: 'Entreno', isTab: true },
  { route: '/plans', slug: 'plans', label: 'Planes', isTab: true },
  { route: '/coach', slug: 'coach', label: 'Coach IA', isTab: true },
  { route: '/profile', slug: 'profile', label: 'Perfil', isTab: true },
  { route: '/login', slug: 'login', label: 'Login', isTab: false },
  { route: '/register', slug: 'register', label: 'Register', isTab: false },
  { route: '/onboarding', slug: 'onboarding', label: 'Onboarding', isTab: false },
];

export function resolveChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return { path: candidate, checked: candidates };
    }
  }
  return { path: null, checked: candidates };
}

export async function launchChromeBrowser({ headed = false, chromePath }) {
  const { chromium } = await import('playwright-core');
  return chromium.launch({
    executablePath: chromePath,
    headless: !headed,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
}

function isAllowlistedUrl(url, allowlist) {
  return allowlist.some((pattern) => {
    if (pattern instanceof RegExp) return pattern.test(url);
    return url.includes(String(pattern));
  });
}

export async function createTestSession(
  browser,
  {
    baseUrl,
    viewport = VIEWPORTS.mobileStd,
    timeout = 45000,
    reducedMotion = 'no-preference',
    allowFailedPatterns = [],
  },
) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    reducedMotion,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(timeout);
  page.setDefaultNavigationTimeout(Math.max(timeout, 45000));

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const allowlist = [...allowFailedPatterns];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Only ignore if allowlisted for explicit negative network tests
      if (!isAllowlistedUrl(text, allowlist)) {
        consoleErrors.push(text);
      }
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err?.message || String(err));
  });

  page.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    if (status >= 400 && !isAllowlistedUrl(url, allowlist)) {
      failedRequests.push({ url, status });
    }
  });

  page.on('requestfailed', (req) => {
    const url = req.url();
    if (!isAllowlistedUrl(url, allowlist)) {
      failedRequests.push({
        url,
        status: 0,
        failure: req.failure()?.errorText || 'requestfailed',
      });
    }
  });

  async function gotoRoute(routePath, { waitForContent = true } = {}) {
    const targetUrl = `${baseUrl}${routePath}`;
    await page.goto(targetUrl, {
      waitUntil: 'domcontentloaded',
      timeout: Math.max(timeout, 45000),
    });
    if (waitForContent) {
      await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
      await page
        .waitForFunction(
          () => Boolean(document.body && document.body.innerText.trim().length > 0),
          { timeout: Math.min(timeout, 15000) },
        )
        .catch(() => {});
      await page.waitForTimeout(200);
    }
  }

  async function screenshot(outDir, filename) {
    const dir = path.join(outDir, 'screenshots');
    fs.mkdirSync(dir, { recursive: true });
    const fullPath = path.join(dir, filename);
    await page.screenshot({ path: fullPath, fullPage: true });
    return `screenshots/${filename}`;
  }

  return {
    context,
    page,
    baseUrl,
    viewport,
    telemetry: {
      consoleErrors,
      pageErrors,
      failedRequests,
    },
    allowFailed(pattern) {
      allowlist.push(pattern);
    },
    clearTelemetry() {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      failedRequests.length = 0;
    },
    gotoRoute,
    screenshot,
    async close() {
      await context.close().catch(() => {});
    },
  };
}

export async function waitForPathname(page, expectedPath, timeout = 15000) {
  await page.waitForFunction(
    (target) => window.location.pathname === target,
    expectedPath,
    { timeout },
  );
}

export async function clickNavTab(page, tabLabel) {
  const clicked = await page.evaluate((label) => {
    const tabLabels = ['Hoy', 'Entreno', 'Planes', 'Coach IA', 'Perfil'];
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        parseFloat(style.opacity || '1') > 0 &&
        rect.width > 0 &&
        rect.height > 0
      );
    };

    const navContainers = Array.from(
      document.querySelectorAll('nav, [role="tablist"], header'),
    ).filter(isVisible);

    // Try finding explicit nav/tablist container first
    for (const nav of navContainers) {
      const candidates = Array.from(
        nav.querySelectorAll('a, button, [role="tab"], [role="link"], [role="button"], [tabindex="0"]'),
      ).filter(isVisible);
      for (const el of candidates) {
        const text = (el.innerText || el.getAttribute('aria-label') || '').trim();
        if (text === label || text.split(/\s+/).includes(label)) {
          el.click();
          return true;
        }
      }
    }

    // Fallback: locate the smallest container holding >= 3 primary tab labels
    const allDivs = Array.from(document.querySelectorAll('div, nav, aside, header')).filter(
      isVisible,
    );
    let bestNav = null;
    let bestArea = Infinity;
    for (const el of allDivs) {
      const txt = el.innerText || '';
      const matched = tabLabels.filter((t) => txt.includes(t));
      if (matched.length >= 4) {
        const rect = el.getBoundingClientRect();
        const area = rect.width * rect.height;
        if (area > 0 && area < bestArea) {
          bestArea = area;
          bestNav = el;
        }
      }
    }

    if (bestNav) {
      const items = Array.from(
        bestNav.querySelectorAll('a, button, [role="tab"], [role="link"], [role="button"], [tabindex="0"]'),
      ).filter(isVisible);
      for (const item of items) {
        const txt = (item.innerText || item.getAttribute('aria-label') || '').trim();
        if (txt === label) {
          item.click();
          return true;
        }
      }
      // Last resort inside bestNav: exact text leaf clickable ancestor
      const leaves = Array.from(bestNav.querySelectorAll('*')).filter(
        (n) => isVisible(n) && (n.innerText || '').trim() === label,
      );
      if (leaves.length > 0) {
        const target =
          leaves[0].closest('a, button, [role="tab"], [role="link"], [role="button"], [tabindex="0"]') ||
          leaves[0];
        target.click();
        return true;
      }
    }

    return false;
  }, tabLabel);

  if (!clicked) {
    // Final Playwright text fallback
    await page.getByText(tabLabel, { exact: true }).last().click();
  }
}

export async function findVisibleNavContainerRect(page) {
  return page.evaluate(() => {
    const tabLabels = ['Hoy', 'Entreno', 'Planes', 'Coach IA', 'Perfil'];
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        parseFloat(style.opacity || '1') > 0 &&
        rect.width > 0 &&
        rect.height > 0
      );
    };

    const candidates = Array.from(
      document.querySelectorAll('nav, [role="tablist"], aside, div'),
    ).filter(isVisible);

    let best = null;
    let bestArea = Infinity;
    for (const el of candidates) {
      const txt = el.innerText || '';
      const count = tabLabels.filter((label) => txt.includes(label)).length;
      if (count >= 4) {
        const rect = el.getBoundingClientRect();
        const area = rect.width * rect.height;
        // Nav container shouldn't be the entire page wrapper
        const isPageWrapper = rect.height > window.innerHeight * 0.85 && rect.width > window.innerWidth * 0.85;
        if (!isPageWrapper && area > 0 && area < bestArea) {
          bestArea = area;
          best = {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            right: rect.right,
            bottom: rect.bottom,
          };
        }
      }
    }
    return best;
  });
}

export async function clickHydrationButton(page, delta) {
  const ok = await page.evaluate((dir) => {
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        rect.width > 0 &&
        rect.height > 0
      );
    };

    const containers = Array.from(document.querySelectorAll('div, section')).filter((el) => {
      if (!isVisible(el)) return false;
      const txt = el.innerText || '';
      return txt.includes('Hidratación') && txt.includes('vasos') && !txt.includes('Tus comidas de hoy');
    });

    containers.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return ra.width * ra.height - rb.width * rb.height;
    });

    const card = containers[0];
    if (!card) return false;

    const btns = Array.from(
      card.querySelectorAll('button, [role="button"], [tabindex="0"]'),
    ).filter(isVisible);

    if (btns.length < 2) return false;

    // Sort left-to-right so index 0 is '-' and index 1 is '+'
    btns.sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x);

    const ariaTarget = btns.find((b) => {
      const label = (b.getAttribute('aria-label') || '').toLowerCase();
      return dir < 0
        ? label.includes('quitar') || label.includes('restar') || label.includes('menos')
        : label.includes('agregar') || label.includes('sumar') || label.includes('más');
    });

    const target = ariaTarget || (dir < 0 ? btns[0] : btns[btns.length - 1]);
    target.click();
    return true;
  }, delta);

  if (!ok) {
    throw new Error(`Could not locate hydration ${delta > 0 ? '+' : '-'} button`);
  }
}

export async function openSectionAddModal(page, sectionTitle) {
  const ok = await page.evaluate((title) => {
    const allSections = ['Desayuno', 'Almuerzo', 'Cena', 'Snacks'];
    const others = allSections.filter((s) => s !== title);
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        rect.width > 0 &&
        rect.height > 0
      );
    };

    const cards = Array.from(document.querySelectorAll('div, section')).filter((el) => {
      if (!isVisible(el)) return false;
      const txt = el.innerText || '';
      return (
        txt.includes(title) &&
        (txt.includes('kcal') || txt.includes('Sin registros')) &&
        others.every((o) => !txt.includes(o))
      );
    });

    cards.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return ra.width * ra.height - rb.width * rb.height;
    });

    const card = cards[0];
    if (!card) return false;

    const btns = Array.from(
      card.querySelectorAll('button, [role="button"], [tabindex="0"]'),
    ).filter(isVisible);
    if (btns.length === 0) return false;

    const ariaBtn = btns.find((b) =>
      (b.getAttribute('aria-label') || '').toLowerCase().includes('agregar'),
    );
    // The '+' button is always at the top-right of the section card
    btns.sort((a, b) => a.getBoundingClientRect().y - b.getBoundingClientRect().y);
    (ariaBtn || btns[0]).click();
    return true;
  }, sectionTitle);

  if (!ok) {
    throw new Error(`Could not locate '+' button for meal section "${sectionTitle}"`);
  }
}

export async function deleteMealRow(page, mealName) {
  const ok = await page.evaluate((name) => {
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        rect.width > 0 &&
        rect.height > 0
      );
    };

    const rows = Array.from(document.querySelectorAll('div')).filter((el) => {
      if (!isVisible(el)) return false;
      const txt = el.innerText || '';
      if (!txt.includes(name) || txt.includes('Tus comidas de hoy')) return false;
      return el.querySelectorAll('button, [role="button"], [tabindex="0"]').length >= 1;
    });

    rows.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return ra.width * ra.height - rb.width * rb.height;
    });

    const row = rows[0];
    if (!row) return false;

    const btns = Array.from(
      row.querySelectorAll('button, [role="button"], [tabindex="0"]'),
    ).filter(isVisible);
    if (btns.length === 0) return false;

    btns.sort((a, b) => b.getBoundingClientRect().x - a.getBoundingClientRect().x);
    btns[0].click();
    return true;
  }, mealName);

  if (!ok) {
    throw new Error(`Could not locate delete button for meal "${mealName}"`);
  }
}

export async function clickProfileCalorieStep(page, delta) {
  const ok = await page.evaluate((dir) => {
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        rect.width > 0 &&
        rect.height > 0
      );
    };

    const cards = Array.from(document.querySelectorAll('div, section')).filter((el) => {
      if (!isVisible(el)) return false;
      const txt = el.innerText || '';
      return txt.includes('Meta diaria de calorías') && !txt.includes('Tu plan actual');
    });

    cards.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return ra.width * ra.height - rb.width * rb.height;
    });

    const card = cards[0];
    if (!card) return false;

    const btns = Array.from(
      card.querySelectorAll('button, [role="button"], [tabindex="0"]'),
    ).filter((b) => {
      if (!isVisible(b)) return false;
      const txt = (b.innerText || '').trim();
      return !txt.includes('Recalcular objetivo');
    });

    if (btns.length < 2) return false;
    btns.sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x);
    const target = dir < 0 ? btns[0] : btns[btns.length - 1];
    target.click();
    return true;
  }, delta);

  if (!ok) {
    throw new Error(`Could not locate profile calorie ${delta > 0 ? '+' : '-'} button`);
  }
}

export async function ensureProfileApiInputVisible(page) {
  const placeholderInput = page.locator(
    'input[placeholder*="192.168"], input[placeholder*="localhost"], input[placeholder*="http"]',
  );
  if ((await placeholderInput.count()) > 0 && (await placeholderInput.first().isVisible())) {
    return placeholderInput.first();
  }

  // Handle M3 collapsible accordion ("Avanzado / Servidor API")
  const toggle = page.getByText(/Avanzado|Servidor API|Servidor Backend/i).first();
  if (await toggle.isVisible()) {
    await toggle.click();
    await page.waitForTimeout(200);
  }

  await placeholderInput.first().waitFor({ state: 'visible', timeout: 5000 });
  return placeholderInput.first();
}

export async function sendCoachMessageViaButton(page) {
  const ok = await page.evaluate(() => {
    const input = document.querySelector('input[placeholder*="duda nutricional"]');
    if (!input) return false;
    const inputRect = input.getBoundingClientRect();
    let parent = input.parentElement;
    for (let i = 0; i < 4 && parent; i += 1) {
      const btns = Array.from(
        parent.querySelectorAll('button, [role="button"], [tabindex="0"]'),
      ).filter((el) => {
        if (el === input) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.x >= inputRect.x;
      });
      if (btns.length > 0) {
        btns[btns.length - 1].click();
        return true;
      }
      parent = parent.parentElement;
    }
    return false;
  });

  if (!ok) {
    await page.getByPlaceholder('Escribe tu duda nutricional...').press('Enter');
  }
}

export async function setupMockVitalFitApi(page, options = {}) {
  const {
    user = {
      id: 'user-e2e-1',
      name: 'María Gómez',
      email: 'maria@vitalfit.app',
      role: 'CLIENT',
      targetCalories: 2000,
      targetProtein: 145,
      targetCarbs: 210,
      targetFats: 64,
      weight: 68,
      height: 168,
      dietaryGoal: 'Definición saludable',
    },
    accessToken = 'e2e-jwt-token',
    meals = [
      {
        id: 'm-api-1',
        name: 'Bowl de salmón API',
        mealType: 'lunch',
        calories: 540,
        protein: 40,
        carbs: 48,
        fat: 18,
      },
    ],
    routines = [
      {
        id: 'r-1',
        name: 'Fuerza 4 días',
        isActive: true,
        days: [
          {
            dayNumber: 1,
            name: 'Tren Superior',
            exercises: [
              { id: 'ex-1', name: 'Press militar con mancuernas', sets: 4, reps: '10', muscleGroup: 'Hombros' },
              { id: 'ex-2', name: 'Jalón al pecho', sets: 4, reps: '12', muscleGroup: 'Espalda' },
            ],
          },
          {
            dayNumber: 2,
            name: 'Tren Inferior',
            exercises: [
              { id: 'ex-3', name: 'Sentadilla goblet', sets: 4, reps: '12', muscleGroup: 'Piernas' },
            ],
          },
        ],
      },
    ],
    chatReply = 'Con tus calorías restantes te recomiendo 150g de pechuga a la plancha con vegetales.',
    loginStatus = 200,
    loginErrorMessage = 'Credenciales inválidas',
    abortChat = false,
    abortAuth = false,
  } = options;

  const state = {
    meals: [...meals],
    requests: [],
    createdPayloads: [],
  };

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();
    state.requests.push({ method, url });

    if (url.includes('/auth/login')) {
      if (abortAuth) {
        await route.abort('failed');
        return;
      }
      if (loginStatus >= 400) {
        await route.fulfill({
          status: loginStatus,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: loginErrorMessage }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { accessToken, user } }),
      });
      return;
    }

    if (url.includes('/auth/register')) {
      if (abortAuth) {
        await route.abort('failed');
        return;
      }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { accessToken, user } }),
      });
      return;
    }

    if (url.includes('/meals/user/') && url.includes('/range')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: state.meals }),
      });
      return;
    }

    if (url.includes('/meals/chat-recommendation/')) {
      if (abortChat) {
        await route.abort('failed');
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { reply: chatReply, text: chatReply } }),
      });
      return;
    }

    if (url.includes('/meals/') && method === 'POST' && !url.includes('/analyze/photo')) {
      let body = {};
      try {
        body = JSON.parse(req.postData() || '{}');
      } catch {
        body = {};
      }
      const created = { id: `m-api-${Date.now()}`, ...body };
      state.createdPayloads.push(created);
      state.meals.unshift(created);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: created }),
      });
      return;
    }

    if (url.includes('/meals/') && method === 'DELETE') {
      const id = url.split('/meals/')[1]?.split('?')[0];
      state.meals = state.meals.filter((m) => m.id !== id);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { deleted: id } }),
      });
      return;
    }

    if (url.includes('/routines/client/')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: routines }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: {} }),
    });
  });

  return state;
}
