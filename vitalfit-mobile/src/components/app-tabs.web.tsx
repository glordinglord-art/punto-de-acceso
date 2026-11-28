import { Ionicons } from '@expo/vector-icons';
import { type Href, Link, Slot, usePathname } from 'expo-router';
import React from 'react';

import { VitalPalette } from '@/constants/vitalfit';
import { useColorScheme } from '@/hooks/use-color-scheme';

import classes from './app-tabs.web.module.css';

interface NavTabItem {
  href: Href;
  path: string;
  label: string;
  iconFocused: keyof typeof Ionicons.glyphMap;
  iconOutline: keyof typeof Ionicons.glyphMap;
}

const NAV_TABS: NavTabItem[] = [
  {
    href: '/',
    path: '/',
    label: 'Hoy',
    iconFocused: 'sunny',
    iconOutline: 'sunny-outline',
  },
  {
    href: '/workout',
    path: '/workout',
    label: 'Entreno',
    iconFocused: 'barbell',
    iconOutline: 'barbell-outline',
  },
  {
    href: '/plans',
    path: '/plans',
    label: 'Planes',
    iconFocused: 'ribbon',
    iconOutline: 'ribbon-outline',
  },
  {
    href: '/coach',
    path: '/coach',
    label: 'Coach IA',
    iconFocused: 'sparkles',
    iconOutline: 'sparkles-outline',
  },
  {
    href: '/profile',
    path: '/profile',
    label: 'Perfil',
    iconFocused: 'person',
    iconOutline: 'person-outline',
  },
];

const CHROME_HIDDEN_ROUTES = ['/login', '/register', '/onboarding'];

function isRouteActive(pathname: string, tabPath: string): boolean {
  if (tabPath === '/') {
    return pathname === '/' || pathname === '/index';
  }
  return pathname === tabPath || pathname.startsWith(`${tabPath}/`);
}

function shouldHideNav(pathname: string): boolean {
  return CHROME_HIDDEN_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

export default function AppTabs() {
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  const theme = VitalPalette[isDark ? 'dark' : 'light'];
  const pathname = usePathname();
  const hideNav = shouldHideNav(pathname);

  return (
    <div className={classes.shell} data-theme={isDark ? 'dark' : 'light'}>
      {!hideNav && (
        <aside className={classes.navRail}>
          <div className={classes.brandHeader}>
            <div className={classes.brandIcon} aria-hidden="true">
              <Ionicons name="sparkles" size={18} color="#FFFFFF" />
            </div>
            <div className={classes.brandTextCol}>
              <span className={classes.brandTitle}>VitalFit</span>
              <span className={classes.brandSubtitle}>Nutrición &amp; Entreno</span>
            </div>
          </div>

          <nav aria-label="Navegación principal" className={classes.nav}>
            <div className={classes.navList}>
              {NAV_TABS.map((tab) => {
                const active = isRouteActive(pathname, tab.path);
                return (
                  <Link
                    key={tab.path}
                    href={tab.href}
                    aria-current={active ? 'page' : undefined}
                    className={
                      active ? `${classes.navLink} ${classes.navLinkActive}` : classes.navLink
                    }>
                    <Ionicons
                      name={active ? tab.iconFocused : tab.iconOutline}
                      size={20}
                      color={active ? theme.primaryText : theme.textMuted}
                    />
                    <span className={classes.navLabel}>{tab.label}</span>
                  </Link>
                );
              })}
            </div>
          </nav>
        </aside>
      )}

      <main className={hideNav ? classes.authMain : classes.main}>
        <Slot />
      </main>
    </div>
  );
}
