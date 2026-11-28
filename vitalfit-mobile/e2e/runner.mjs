import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import {
  VIEWPORTS,
  ROUTES,
  resolveChromeExecutable,
  launchChromeBrowser,
  createTestSession,
  openSectionAddModal,
} from './helpers/browser.mjs';
import { getTier1Tests } from './tiers/tier1-features.mjs';
import { getTier2Tests } from './tiers/tier2-boundaries.mjs';
import { getTier3Tests } from './tiers/tier3-combinations.mjs';
import { getTier4Tests } from './tiers/tier4-scenarios.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const E2E_DIR = __dirname;
const PROJECT_ROOT = path.resolve(E2E_DIR, '..');

function parseArgs(argv) {
  const opts = {
    url: process.env.E2E_BASE_URL || '',
    startServer: false,
    port: 8083,
    out: path.join(E2E_DIR, 'artifacts'),
    tier: 'all',
    feature: '',
    screenshotsOnly: false,
    timeout: 45000,
    headed: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--url' && argv[i + 1]) {
      opts.url = argv[++i];
    } else if (arg === '--start-server') {
      opts.startServer = true;
    } else if (arg === '--port' && argv[i + 1]) {
      opts.port = Number(argv[++i]);
    } else if (arg === '--out' && argv[i + 1]) {
      opts.out = path.resolve(process.cwd(), argv[++i]);
    } else if (arg === '--tier' && argv[i + 1]) {
      opts.tier = argv[++i];
    } else if (arg === '--feature' && argv[i + 1]) {
      opts.feature = argv[++i];
    } else if (arg === '--screenshots-only') {
      opts.screenshotsOnly = true;
    } else if (arg === '--timeout' && argv[i + 1]) {
      opts.timeout = Number(argv[++i]);
    } else if (arg === '--headed') {
      opts.headed = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node e2e/runner.mjs [--url <baseUrl>] [--start-server] [--port 8083] [--out <dir>] [--tier 1|2|3|4|all] [--feature <prefix>] [--screenshots-only] [--timeout 45000] [--headed]',
      );
      process.exit(0);
    } else {
      console.error(`Unknown or incomplete CLI argument: ${arg}`);
      process.exit(2);
    }
  }

  if (!Number.isFinite(opts.port) || opts.port <= 0) {
    console.error(`Invalid --port value: ${opts.port}`);
    process.exit(2);
  }
  if (!Number.isFinite(opts.timeout) || opts.timeout <= 0) {
    console.error(`Invalid --timeout value: ${opts.timeout}`);
    process.exit(2);
  }
  if (!opts.url) {
    opts.url = `http://localhost:${opts.port}`;
  }
  opts.url = opts.url.replace(/\/+$/, '');
  return opts;
}

function ensurePlaywrightCore() {
  const pwPkg = path.join(E2E_DIR, 'node_modules', 'playwright-core', 'package.json');
  if (fs.existsSync(pwPkg)) {
    return true;
  }
  console.log('[bootstrap] playwright-core missing in e2e/node_modules; installing automatically...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npmCmd, ['install', '--no-audit', '--no-fund'], {
    cwd: E2E_DIR,
    env: {
      ...process.env,
      PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1',
    },
    stdio: 'inherit',
  });
  return res.status === 0 && fs.existsSync(pwPkg);
}

async function pollHttp200(url, maxWaitMs = 90000) {
  const start = Date.now();
  let lastErr = '';
  while (Date.now() - start < maxWaitMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (res.status >= 200 && res.status < 400) {
        return true;
      }
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err?.message || String(err);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Timed out after ${maxWaitMs}ms waiting for ${url} (last error: ${lastErr})`);
}

function startExpoServer(port) {
  const logs = [];
  const env = {
    ...process.env,
    NODE_OPTIONS: [process.env.NODE_OPTIONS, '--use-system-ca'].filter(Boolean).join(' '),
    CI: '1',
    BROWSER: 'none',
  };

  const child =
    process.platform === 'win32'
      ? spawn('cmd.exe', ['/c', 'npx', 'expo', 'start', '--web', '--port', String(port)], {
          cwd: PROJECT_ROOT,
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
      : spawn('npx', ['expo', 'start', '--web', '--port', String(port)], {
          cwd: PROJECT_ROOT,
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
        });

  child.stdout?.on('data', (chunk) => {
    const text = chunk.toString();
    logs.push(text);
    if (logs.length > 100) logs.shift();
  });
  child.stderr?.on('data', (chunk) => {
    const text = chunk.toString();
    logs.push(text);
    if (logs.length > 100) logs.shift();
  });

  return {
    child,
    getLogs: () => logs.join(''),
  };
}

function killProcessTree(child) {
  if (!child || !child.pid) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/T', '/F', '/PID', String(child.pid)], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // Process may already have exited
  }
}

function parseTierSelection(tierArg) {
  if (tierArg === 'all') return ['1', '2', '3', '4'];
  const parts = tierArg
    .split(',')
    .map((s) => s.trim())
    .filter((s) => ['1', '2', '3', '4'].includes(s));
  if (parts.length === 0) {
    console.error(`Invalid --tier filter: "${tierArg}" (expected 1|2|3|4|all)`);
    process.exit(2);
  }
  return Array.from(new Set(parts));
}

async function captureReferenceGallery(browser, opts) {
  const gallery = [];
  const galleryViewports = [
    { key: 'mobile-std', vp: VIEWPORTS.mobileStd },
    { key: 'mobile-narrow', vp: VIEWPORTS.mobileNarrow },
    { key: 'desktop-wide', vp: VIEWPORTS.desktopWide },
  ];

  for (const { key, vp } of galleryViewports) {
    const session = await createTestSession(browser, {
      baseUrl: opts.url,
      viewport: vp,
      timeout: opts.timeout,
    });
    try {
      for (const r of ROUTES) {
        try {
          await session.gotoRoute(r.route);
          const file = `gallery_${r.slug}_${vp.label}.png`;
          const relPath = await session.screenshot(opts.out, file);
          gallery.push({
            id: `gallery-${r.slug}-${key}`,
            route: r.route,
            viewport: vp.label,
            state: 'default-demo',
            path: relPath,
          });
        } catch (err) {
          console.warn(`[gallery] Warning capturing ${r.route} @ ${vp.label}: ${err.message}`);
        }
      }

      // AddMealModal capture on mobile-std, mobile-narrow, and desktop-wide
      try {
        await session.gotoRoute('/');
        await openSectionAddModal(session.page, 'Desayuno');
        await session.page.getByText('Registrar comida').first().waitFor({ state: 'visible', timeout: 8000 });
        const modalFile = `gallery_add-meal-modal_${vp.label}.png`;
        const modalRel = await session.screenshot(opts.out, modalFile);
        gallery.push({
          id: `gallery-add-meal-modal-${key}`,
          route: '/ (AddMealModal)',
          viewport: vp.label,
          state: 'modal-open',
          path: modalRel,
        });
      } catch (err) {
        console.warn(`[gallery] Warning capturing AddMealModal @ ${vp.label}: ${err.message}`);
      }
    } finally {
      await session.close();
    }
  }
  return gallery;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const runStart = Date.now();

  if (!ensurePlaywrightCore()) {
    console.error('Fatal: unable to install or resolve playwright-core inside e2e/.');
    process.exit(2);
  }

  const chromeInfo = resolveChromeExecutable();
  if (!chromeInfo.path) {
    console.error(
      `Fatal: Chrome executable not found. Checked: ${chromeInfo.checked.join(', ')}. Set CHROME_PATH env var.`,
    );
    process.exit(2);
  }

  const tiersRequested = parseTierSelection(opts.tier);
  const allTests = [
    ...(tiersRequested.includes('1') ? getTier1Tests() : []),
    ...(tiersRequested.includes('2') ? getTier2Tests() : []),
    ...(tiersRequested.includes('3') ? getTier3Tests() : []),
    ...(tiersRequested.includes('4') ? getTier4Tests() : []),
  ];

  const filterText = opts.feature.trim().toLowerCase();
  const selectedTests = filterText
    ? allTests.filter(
        (t) =>
          t.id.toLowerCase().includes(filterText) ||
          t.feature.toLowerCase().includes(filterText) ||
          t.name.toLowerCase().includes(filterText),
      )
    : allTests;

  if (!opts.screenshotsOnly && selectedTests.length === 0) {
    console.error(`Fatal: 0 tests matched filters (tier=${opts.tier}, feature="${opts.feature}").`);
    process.exit(2);
  }

  let expoServer = null;
  let browser = null;

  const cleanup = () => {
    if (expoServer?.child) {
      killProcessTree(expoServer.child);
      expoServer = null;
    }
  };

  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(143);
  });

  try {
    if (opts.startServer) {
      console.log(`[server] Starting Expo Web on port ${opts.port}...`);
      expoServer = startExpoServer(opts.port);
      try {
        await pollHttp200(`${opts.url}/`, 90000);
        console.log(`[server] Ready at ${opts.url}`);
      } catch (err) {
        console.error(`[server] Startup failed: ${err.message}`);
        console.error(expoServer.getLogs());
        process.exit(2);
      }
    } else {
      try {
        await pollHttp200(`${opts.url}/`, 45000);
      } catch (err) {
        console.error(`Fatal: Target server unreachable at ${opts.url} (${err.message})`);
        process.exit(2);
      }
    }

    fs.mkdirSync(path.join(opts.out, 'screenshots'), { recursive: true });
    browser = await launchChromeBrowser({ headed: opts.headed, chromePath: chromeInfo.path });

    const testResults = [];
    const tierStats = {
      1: { total: 0, passed: 0, failed: 0 },
      2: { total: 0, passed: 0, failed: 0 },
      3: { total: 0, passed: 0, failed: 0 },
      4: { total: 0, passed: 0, failed: 0 },
    };

    if (!opts.screenshotsOnly) {
      console.log(`[runner] Executing ${selectedTests.length} E2E test(s) against ${opts.url}...`);
      for (const testCase of selectedTests) {
        const tStart = Date.now();
        const session = await createTestSession(browser, {
          baseUrl: opts.url,
          viewport: testCase.viewport,
          timeout: opts.timeout,
          reducedMotion: testCase.reducedMotion || 'no-preference',
        });

        let status = 'pass';
        let errorMsg = null;
        let screenshotPath = null;

        try {
          await testCase.run(session, { outDir: opts.out });
        } catch (err) {
          status = 'fail';
          errorMsg = err?.message || String(err);
          try {
            screenshotPath = await session.screenshot(
              opts.out,
              `FAIL_${testCase.id}_${testCase.viewport.label}.png`,
            );
          } catch {
            screenshotPath = null;
          }
        } finally {
          await session.close();
        }

        const durationMs = Date.now() - tStart;
        const tierKey = String(testCase.tier);
        tierStats[tierKey].total += 1;
        if (status === 'pass') {
          tierStats[tierKey].passed += 1;
        } else {
          tierStats[tierKey].failed += 1;
        }

        const mark = status === 'pass' ? 'PASS' : 'FAIL';
        console.log(
          `[${mark}] ${testCase.id} (${testCase.viewport.label}, ${durationMs}ms)${errorMsg ? ` -> ${errorMsg.split('\n')[0]}` : ''}`,
        );

        testResults.push({
          id: testCase.id,
          name: testCase.name,
          tier: testCase.tier,
          feature: testCase.feature,
          route: testCase.route,
          viewport: testCase.viewport.label,
          status,
          durationMs,
          error: errorMsg,
          consoleErrors: [...session.telemetry.consoleErrors],
          pageErrors: [...session.telemetry.pageErrors],
          failedRequests: [...session.telemetry.failedRequests],
          screenshotPath,
        });
      }
    }

    // Always capture deterministic reference gallery (both in full run & --screenshots-only)
    console.log('[gallery] Capturing reference screenshots across 8 routes + AddMealModal...');
    const screenshots = await captureReferenceGallery(browser, opts);

    const total = testResults.length;
    const passed = testResults.filter((t) => t.status === 'pass').length;
    const failed = testResults.filter((t) => t.status === 'fail').length;
    const passRate = total > 0 ? Number(((passed / total) * 100).toFixed(2)) : 100;

    const report = {
      meta: {
        url: opts.url,
        timestamp: new Date().toISOString(),
        chromePath: chromeInfo.path,
        tiersRequested,
        screenshotsOnly: opts.screenshotsOnly,
        durationMs: Date.now() - runStart,
      },
      summary: {
        total,
        passed,
        failed,
        skipped: 0,
        passRate,
      },
      tiers: tierStats,
      tests: testResults,
      screenshots,
    };

    const reportPath = path.join(opts.out, 'report.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
    console.log(
      `[done] Report written to ${reportPath} (${passed}/${total} passed, ${screenshots.length} gallery screenshots, ${report.meta.durationMs}ms)`,
    );

    if (opts.screenshotsOnly) {
      process.exitCode = 0;
    } else {
      process.exitCode = failed === 0 ? 0 : 1;
    }
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    cleanup();
  }
}

main().catch((err) => {
  console.error('Fatal runner error:', err);
  process.exit(2);
});
