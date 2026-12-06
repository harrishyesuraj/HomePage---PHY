// @vitest-environment jsdom
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEVELOPER_PROFILE,
  isAllowedDeveloperUrl,
} from '../../../data/developer';
import { AboutPanel, DeveloperSection } from '../AccountPanels';

afterEach(() => {
  cleanup();
});

describe('Settings > About — Developer section', () => {
  it('renders developer name, title, bio, photo with alt text, and quiet attribution line', () => {
    render(
      <AboutPanel
        canInstallPwa={false}
        isPwaInstalled={false}
        highlightedId={null}
        onInstallPwa={vi.fn()}
        onOpenHomeGuide={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Developer' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'HARRISH YESURAJ P' })).toBeTruthy();
    expect(screen.getByText('Student developer')).toBeTruthy();
    expect(screen.getByText(DEVELOPER_PROFILE.bio)).toBeTruthy();
    expect(screen.getByText('Built with care by HARRISH YESURAJ P')).toBeTruthy();

    // Existing About sections remain below Developer
    const devHeading = screen.getByRole('heading', { name: 'Developer' });
    const appHeading = screen.getByRole('heading', { name: 'Browser Dashboard' });
    expect(
      devHeading.compareDocumentPosition(appHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const img = screen.getByRole('img', {
      name: 'HARRISH YESURAJ P, developer of this dashboard',
    }) as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/developer/profile.webp');
    expect(img.getAttribute('srcset')).toContain('/developer/profile-128.webp 128w');
    expect(img.getAttribute('width')).toBe('96');
    expect(img.getAttribute('height')).toBe('96');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('decoding')).toBe('async');
  });

  it('shows initials fallback with accessible label when the photo fails to load', () => {
    render(<DeveloperSection />);
    const img = screen.getByRole('img', {
      name: 'HARRISH YESURAJ P, developer of this dashboard',
    });

    fireEvent.error(img);

    expect(document.querySelector('img')).toBeNull();
    const fallback = screen.getByRole('img', {
      name: 'HARRISH YESURAJ P, developer of this dashboard',
    });
    expect(fallback.textContent).toBe('HY');
  });

  it('renders LinkedIn and GitHub anchor links with exact HTTPS hrefs and same-tab default', () => {
    render(<DeveloperSection openLinksInNewTab={false} />);

    const linkedin = screen.getByRole('link', {
      name: /LinkedIn/i,
    }) as HTMLAnchorElement;
    const github = screen.getByRole('link', {
      name: /GitHub/i,
    }) as HTMLAnchorElement;

    expect(linkedin.getAttribute('href')).toBe(
      'https://www.linkedin.com/in/harrish-yesuraj-p/',
    );
    expect(github.getAttribute('href')).toBe('https://github.com/harrishyesuraj');

    // Same tab by default (no target="_blank")
    expect(linkedin.getAttribute('target')).toBeNull();
    expect(github.getAttribute('target')).toBeNull();
  });

  it('opens links in a new tab with rel="noopener noreferrer" when openLinksInNewTab is true', () => {
    render(<DeveloperSection openLinksInNewTab />);

    const linkedin = screen.getByRole('link', { name: /LinkedIn/i });
    const github = screen.getByRole('link', { name: /GitHub/i });

    expect(linkedin.getAttribute('target')).toBe('_blank');
    expect(linkedin.getAttribute('rel')).toBe('noopener noreferrer');
    expect(github.getAttribute('target')).toBe('_blank');
    expect(github.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('only allows the two exact https developer URLs', () => {
    expect(isAllowedDeveloperUrl('https://www.linkedin.com/in/harrish-yesuraj-p/')).toBe(true);
    expect(isAllowedDeveloperUrl('https://github.com/harrishyesuraj')).toBe(true);
    expect(isAllowedDeveloperUrl('http://github.com/harrishyesuraj')).toBe(false);
    expect(isAllowedDeveloperUrl('https://evil.example/phish')).toBe(false);
    expect(isAllowedDeveloperUrl('javascript:alert(1)')).toBe(false);
  });

  it('ships optimized WebP developer photos (<80 KB) and precaches them in sw.js', () => {
    const p512 = statSync(resolve(process.cwd(), 'public/developer/profile.webp')).size;
    const p128 = statSync(resolve(process.cwd(), 'public/developer/profile-128.webp')).size;
    expect(p512).toBeGreaterThan(0);
    expect(p512).toBeLessThan(80 * 1024);
    expect(p128).toBeGreaterThan(0);
    expect(p128).toBeLessThan(20 * 1024);

    const sw = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
    expect(sw).toContain("'/developer/profile.webp'");
    expect(sw).toContain("'/developer/profile-128.webp'");
  });
});
