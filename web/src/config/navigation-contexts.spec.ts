import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  applicationNavigationContext,
  navigationContexts,
  organizationNavigationContext,
  publicNavigationContext,
  rootNavigationContext,
  settingsNavigationContext,
} from './navigation-contexts';

const tApp = i18next.getFixedT(null, 'app');

describe('navigation-contexts', () => {
  describe('rootNavigationContext', () => {
    it('should have type "root"', () => {
      expect(rootNavigationContext.type).toBe('root');
    });

    it('should contain all expected navigation items', () => {
      expect(rootNavigationContext.items).toHaveLength(4);

      const labels = rootNavigationContext.items.map((item) =>
        tApp(item.labelKey),
      );
      expect(labels).toContain('Applications');
      expect(labels).toContain('New application');
      expect(labels).toContain('Agenda');
      expect(labels).toContain('Notes');
      // Tali opens from "Ask Tali" above the nav, not from a nav item.
      expect(labels).not.toContain('Assistant');
    });

    it('should have all items visible in navigation', () => {
      rootNavigationContext.items.forEach((item) => {
        expect(item.showInNav).toBe(true);
      });
    });

    it('should have correct routes', () => {
      const routes = rootNavigationContext.items.map((item) => item.to);
      expect(routes).toContain('/applications');
      expect(routes).toContain('/cv-analysis');
      expect(routes).toContain('/agenda');
      expect(routes).toContain('/notes');
      expect(routes).not.toContain('/ai-chat');
    });

    it('should have icons for all items', () => {
      rootNavigationContext.items.forEach((item) => {
        expect(item.icon).toBeDefined();
        expect(typeof item.icon).toBe('string');
      });
    });

    it('should have order defined for all items', () => {
      rootNavigationContext.items.forEach((item) => {
        expect(item.order).toBeDefined();
        expect(typeof item.order).toBe('number');
      });
    });
  });

  describe('applicationNavigationContext', () => {
    it('should have type "application"', () => {
      expect(applicationNavigationContext.type).toBe('application');
    });

    it('should contain all expected navigation items', () => {
      expect(applicationNavigationContext.items).toHaveLength(3);

      const labels = applicationNavigationContext.items.map((item) =>
        tApp(item.labelKey),
      );
      expect(labels).toContain('Roadmap');
      expect(labels).toContain('Simulations');
      expect(labels).toContain('Analytics');
    });

    it('should have parent context set to "root"', () => {
      expect(applicationNavigationContext.parentContext).toBe('root');
    });

    it('should have all items visible in navigation', () => {
      applicationNavigationContext.items.forEach((item) => {
        expect(item.showInNav).toBe(true);
      });
    });

    it('should have correct routes', () => {
      const routes = applicationNavigationContext.items.map((item) => item.to);
      expect(routes).toContain('/roadmap');
      expect(routes).toContain('/simulations');
      expect(routes).toContain('/analytics');
    });

    it('should have icons for all items', () => {
      applicationNavigationContext.items.forEach((item) => {
        expect(item.icon).toBeDefined();
        expect(typeof item.icon).toBe('string');
      });
    });
  });

  describe('publicNavigationContext', () => {
    it('should have type "public"', () => {
      expect(publicNavigationContext.type).toBe('public');
    });

    it('should contain all expected navigation items', () => {
      expect(publicNavigationContext.items).toHaveLength(4);

      const labels = publicNavigationContext.items.map((item) =>
        tApp(item.labelKey),
      );
      expect(labels).toContain('Home');
      expect(labels).toContain('About');
      expect(labels).toContain('Login');
      expect(labels).toContain('Register');
    });

    it('should have all items visible in navigation', () => {
      publicNavigationContext.items.forEach((item) => {
        expect(item.showInNav).toBe(true);
      });
    });

    it('should have correct routes', () => {
      const routes = publicNavigationContext.items.map((item) => item.to);
      expect(routes).toContain('/');
      expect(routes).toContain('/about');
      expect(routes).toContain('/login');
      expect(routes).toContain('/register');
    });
  });

  describe('settingsNavigationContext', () => {
    it('should have type "settings"', () => {
      expect(settingsNavigationContext.type).toBe('settings');
    });

    it('should contain all expected navigation items', () => {
      expect(settingsNavigationContext.items).toHaveLength(4);

      const labels = settingsNavigationContext.items.map((item) =>
        tApp(item.labelKey),
      );
      expect(labels).toContain('Profile');
      expect(labels).toContain('Billing');
      expect(labels).toContain('Integrations');
      expect(labels).toContain('Security');
    });

    it('should have all items visible in navigation', () => {
      settingsNavigationContext.items.forEach((item) => {
        expect(item.showInNav).toBe(true);
      });
    });

    it('should have correct routes starting with /settings', () => {
      settingsNavigationContext.items.forEach((item) => {
        expect(item.to).toMatch(/^\/settings\//);
      });
    });

    it('should have specific settings routes', () => {
      const routes = settingsNavigationContext.items.map((item) => item.to);
      expect(routes).toContain('/settings/profile');
      expect(routes).toContain('/settings/billing');
      expect(routes).toContain('/settings/integrations');
      expect(routes).toContain('/settings/security');
    });
  });

  describe('organizationNavigationContext', () => {
    it('should have type "organization"', () => {
      expect(organizationNavigationContext.type).toBe('organization');
    });

    it('should contain all expected navigation items', () => {
      expect(organizationNavigationContext.items).toHaveLength(3);

      const labels = organizationNavigationContext.items.map((item) =>
        tApp(item.labelKey),
      );
      expect(labels).toContain('Members');
      expect(labels).toContain('Invites');
      expect(labels).toContain('Settings');
    });

    it('should have parent context set to "root"', () => {
      expect(organizationNavigationContext.parentContext).toBe('root');
    });

    it('should have all items visible in navigation', () => {
      organizationNavigationContext.items.forEach((item) => {
        expect(item.showInNav).toBe(true);
      });
    });

    it('should have correct routes starting with /organization', () => {
      organizationNavigationContext.items.forEach((item) => {
        expect(item.to).toMatch(/^\/organization\//);
      });
    });

    it('should have specific organization routes', () => {
      const routes = organizationNavigationContext.items.map((item) => item.to);
      expect(routes).toContain('/organization/members');
      expect(routes).toContain('/organization/invites');
      expect(routes).toContain('/organization/settings');
    });
  });

  describe('navigationContexts', () => {
    it('should contain all navigation contexts', () => {
      expect(Object.keys(navigationContexts)).toHaveLength(5);
    });

    it('should have root context', () => {
      expect(navigationContexts.root).toBeDefined();
      expect(navigationContexts.root).toBe(rootNavigationContext);
    });

    it('should have application context', () => {
      expect(navigationContexts.application).toBeDefined();
      expect(navigationContexts.application).toBe(applicationNavigationContext);
    });

    it('should have public context', () => {
      expect(navigationContexts.public).toBeDefined();
      expect(navigationContexts.public).toBe(publicNavigationContext);
    });

    it('should have settings context', () => {
      expect(navigationContexts.settings).toBeDefined();
      expect(navigationContexts.settings).toBe(settingsNavigationContext);
    });

    it('should have organization context', () => {
      expect(navigationContexts.organization).toBeDefined();
      expect(navigationContexts.organization).toBe(
        organizationNavigationContext,
      );
    });

    it('should have all contexts with valid structure', () => {
      Object.values(navigationContexts).forEach((context) => {
        expect(context.type).toBeDefined();
        expect(context.items).toBeDefined();
        expect(Array.isArray(context.items)).toBe(true);
      });
    });
  });
});
