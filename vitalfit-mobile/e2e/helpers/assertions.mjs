import { findVisibleNavContainerRect } from './browser.mjs';

export function assert(condition, message) {
  if (!condition) {
    throw new Error(message || 'Assertion failed');
  }
}

export function assertCleanTelemetry(
  session,
  { allowConsoleErrors = false, allowFailedRequests = false } = {},
) {
  const { consoleErrors, pageErrors, failedRequests } = session.telemetry;
  assert(
    pageErrors.length === 0,
    `Uncaught pageerror(s): ${pageErrors.join(' | ')}`,
  );
  if (!allowConsoleErrors) {
    assert(
      consoleErrors.length === 0,
      `Console error(s): ${consoleErrors.join(' | ')}`,
    );
  }
  if (!allowFailedRequests) {
    assert(
      failedRequests.length === 0,
      `Failed HTTP/network request(s): ${failedRequests
        .map((r) => `${r.status} ${r.url}${r.failure ? ` (${r.failure})` : ''}`)
        .join(' | ')}`,
    );
  }
}

export async function assertNoHorizontalOverflow(page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert(
    metrics.scrollWidth <= metrics.clientWidth,
    `Horizontal overflow detected: scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`,
  );
}

export async function assertNoExpoStarter(page) {
  const bodyText = await page.evaluate(() => (document.body ? document.body.innerText : ''));
  assert(
    !bodyText.includes('Expo Starter'),
    'Leftover "Expo Starter" navigation shell text is still rendered on the page',
  );
}

export async function assertNoRawFetchError(page) {
  const bodyText = await page.evaluate(() => (document.body ? document.body.innerText : ''));
  assert(
    !/TypeError:\s*Failed to fetch|\bFailed to fetch\b/i.test(bodyText),
    `Raw browser fetch error leaked into UI: "${bodyText.slice(0, 300)}"`,
  );
}

export async function assertAllVisibleImagesLoaded(page, { requireAtLeastOne = false } = {}) {
  const imgs = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('img'));
    return all
      .filter((img) => {
        const style = window.getComputedStyle(img);
        const rect = img.getBoundingClientRect();
        return (
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          parseFloat(style.opacity || '1') > 0 &&
          rect.width > 0 &&
          rect.height > 0
        );
      })
      .map((img) => ({
        src: img.currentSrc || img.getAttribute('src') || '(no src)',
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
      }));
  });

  if (requireAtLeastOne) {
    assert(imgs.length > 0, 'Expected at least one visible <img> element, found 0');
  }

  for (const img of imgs) {
    assert(
      img.complete && img.naturalWidth > 0,
      `Visible image failed to load: src="${img.src}" complete=${img.complete} naturalWidth=${img.naturalWidth}`,
    );
  }
  return imgs;
}

export async function assertInteractiveControlsUnclipped(page) {
  const violations = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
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

    const controls = Array.from(
      document.querySelectorAll('button, [role="button"], a, input, textarea'),
    ).filter(isVisible);

    const issues = [];
    for (const el of controls) {
      const rect = el.getBoundingClientRect();
      // Ignore off-screen horizontally scrolled carousel items only if intentionally scrolled inside overflow-x container;
      // otherwise all interactive controls must stay within viewport width.
      const clippedLeft = rect.left < -1;
      const clippedRight = rect.right > vw + 1;
      if (clippedLeft || clippedRight) {
        issues.push({
          tag: el.tagName.toLowerCase(),
          text: (el.innerText || el.getAttribute('placeholder') || el.getAttribute('aria-label') || '').slice(0, 40),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          vw,
        });
      }
    }
    return issues;
  });

  assert(
    violations.length === 0,
    `Clipped interactive controls outside viewport: ${JSON.stringify(violations)}`,
  );
}

export async function assertNoNavOverlap(page) {
  const navRect = await findVisibleNavContainerRect(page);
  if (!navRect) return;

  const overlaps = await page.evaluate((nav) => {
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

    const rectsOverlap = (a, b) => {
      const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x));
      const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
      return xOverlap * yOverlap > 8; // > 8px^2 real overlap
    };

    const isInsideNavBounds = (r) =>
      r.x >= nav.x - 2 &&
      r.right <= nav.right + 2 &&
      r.y >= nav.y - 2 &&
      r.bottom <= nav.bottom + 2;

    const keyTargets = Array.from(
      document.querySelectorAll('h1, h2, [role="heading"], input, button, [role="button"]'),
    ).filter((el) => {
      if (!isVisible(el)) return false;
      const rect = el.getBoundingClientRect();
      if (isInsideNavBounds(rect)) return false;
      const txt = (el.innerText || '').trim();
      if (tabLabels.includes(txt)) return false;
      // Only inspect elements currently in the visible viewport
      return rect.bottom > 0 && rect.top < window.innerHeight;
    });

    const found = [];
    for (const el of keyTargets) {
      const rect = el.getBoundingClientRect();
      if (rectsOverlap(nav, { x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom })) {
        found.push({
          tag: el.tagName.toLowerCase(),
          text: (el.innerText || el.getAttribute('placeholder') || el.getAttribute('aria-label') || '').slice(0, 40),
          elRect: {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            right: Math.round(rect.right),
            bottom: Math.round(rect.bottom),
          },
          navRect: {
            x: Math.round(nav.x),
            y: Math.round(nav.y),
            right: Math.round(nav.right),
            bottom: Math.round(nav.bottom),
          },
        });
      }
    }
    return found;
  }, navRect);

  assert(
    overlaps.length === 0,
    `Navigation bar overlaps page controls/headings: ${JSON.stringify(overlaps)}`,
  );
}

export async function assertAddMealMacroInputsUnclipped(page) {
  const result = await page.evaluate(() => {
    const placeholders = ['kcal *', 'Prot (g)', 'Carb (g)', 'Grasa (g)'];
    const vw = document.documentElement.clientWidth;
    const inputs = placeholders.map((ph) => {
      const el = document.querySelector(`input[placeholder="${ph}"]`);
      if (!el) return { ph, missing: true };
      const r = el.getBoundingClientRect();
      return {
        ph,
        missing: false,
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        right: r.right,
        bottom: r.bottom,
      };
    });

    const missing = inputs.filter((i) => i.missing);
    if (missing.length > 0) {
      return { ok: false, reason: `Missing macro input(s): ${missing.map((m) => m.ph).join(', ')}` };
    }

    // Find modal sheet container enclosing 'Registrar comida' and 'Guardar comida'
    const allDivs = Array.from(document.querySelectorAll('div')).filter((d) => {
      const txt = d.innerText || '';
      return txt.includes('Registrar comida') && txt.includes('Guardar comida');
    });
    allDivs.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return ra.width * ra.height - rb.width * rb.height;
    });
    const sheetRect = allDivs[0] ? allDivs[0].getBoundingClientRect() : { left: 0, right: vw };

    for (const inp of inputs) {
      if (inp.width < 50 || inp.height < 28) {
        return { ok: false, reason: `Macro input "${inp.ph}" too small: ${inp.width}x${inp.height}` };
      }
      if (inp.x < sheetRect.left - 1 || inp.right > sheetRect.right + 1 || inp.right > vw + 1) {
        return {
          ok: false,
          reason: `Macro input "${inp.ph}" clipped: [${Math.round(inp.x)}..${Math.round(inp.right)}] vs sheet [${Math.round(sheetRect.left)}..${Math.round(sheetRect.right)}], vw=${vw}`,
        };
      }
    }

    for (let i = 0; i < inputs.length; i += 1) {
      for (let j = i + 1; j < inputs.length; j += 1) {
        const a = inputs[i];
        const b = inputs[j];
        const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x));
        const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
        if (ox * oy > 2) {
          return {
            ok: false,
            reason: `Macro inputs "${a.ph}" and "${b.ph}" overlap (${Math.round(ox)}x${Math.round(oy)})`,
          };
        }
      }
    }

    return { ok: true, inputs, sheetWidth: Math.round(sheetRect.right - sheetRect.left) };
  });

  assert(result.ok, result.reason || 'AddMealModal macro inputs geometry failed');
  return result;
}

function parseRgb(colorStr) {
  const m = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
  if (!m) return null;
  return {
    r: Number(m[1]),
    g: Number(m[2]),
    b: Number(m[3]),
    a: m[4] !== undefined ? Number(m[4]) : 1,
  };
}

function relativeLuminance({ r, g, b }) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export async function assertTextContrastByText(page, text, minRatio = 4.5) {
  const colors = await page.evaluate((targetText) => {
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };
    const nodes = Array.from(document.querySelectorAll('*')).filter(
      (el) => isVisible(el) && (el.innerText || '').trim() === targetText,
    );
    const el = nodes[nodes.length - 1];
    if (!el) return null;

    const fg = window.getComputedStyle(el).color;
    let cur = el;
    let bg = 'rgba(0, 0, 0, 0)';
    while (cur && cur !== document.documentElement) {
      const c = window.getComputedStyle(cur).backgroundColor;
      if (c && c !== 'transparent' && !c.endsWith(', 0)') && c !== 'rgba(0, 0, 0, 0)') {
        bg = c;
        break;
      }
      cur = cur.parentElement;
    }
    if (bg === 'rgba(0, 0, 0, 0)') {
      bg = 'rgb(255, 255, 255)';
    }
    return { fg, bg };
  }, text);

  assert(colors !== null, `Could not find visible element with exact text "${text}" for contrast check`);
  const fg = parseRgb(colors.fg);
  const bg = parseRgb(colors.bg);
  assert(fg && bg, `Unable to parse colors for "${text}": fg=${colors.fg}, bg=${colors.bg}`);
  const ratio = contrastRatio(fg, bg);
  assert(
    ratio >= minRatio,
    `Insufficient WCAG contrast for "${text}": ${ratio.toFixed(2)}:1 < ${minRatio}:1 (fg=${colors.fg}, bg=${colors.bg})`,
  );
  return ratio;
}

export async function assertDesktopCursorPointer(page, selectorTextList = []) {
  const missing = await page.evaluate((labels) => {
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };
    const failed = [];
    for (const label of labels) {
      const matches = Array.from(document.querySelectorAll('*')).filter(
        (el) => isVisible(el) && (el.innerText || '').trim() === label,
      );
      if (matches.length === 0) continue;
      let cur = matches[matches.length - 1];
      let hasPointer = false;
      for (let i = 0; i < 4 && cur; i += 1) {
        if (window.getComputedStyle(cur).cursor === 'pointer') {
          hasPointer = true;
          break;
        }
        cur = cur.parentElement;
      }
      if (!hasPointer) {
        failed.push(label);
      }
    }
    return failed;
  }, selectorTextList);

  assert(
    missing.length === 0,
    `Interactive desktop controls missing cursor:pointer: ${missing.join(', ')}`,
  );
}

export async function assertRunInvariants(
  session,
  {
    checkImages = true,
    checkNavOverlap = true,
    checkOverflow = true,
    checkExpoStarter = true,
    checkRawFetch = true,
    checkTelemetry = true,
    allowConsoleErrors = false,
    allowFailedRequests = false,
  } = {},
) {
  const { page } = session;
  if (checkTelemetry) {
    assertCleanTelemetry(session, { allowConsoleErrors, allowFailedRequests });
  }
  if (checkExpoStarter) {
    await assertNoExpoStarter(page);
  }
  if (checkRawFetch) {
    await assertNoRawFetchError(page);
  }
  if (checkOverflow) {
    await assertNoHorizontalOverflow(page);
  }
  await assertInteractiveControlsUnclipped(page);
  if (checkImages) {
    await assertAllVisibleImagesLoaded(page);
  }
  if (checkNavOverlap) {
    await assertNoNavOverlap(page);
  }
}
