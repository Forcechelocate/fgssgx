// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'dashboard/xBot/src/pages/user/CommunityPage.jsx'), 'utf8');

// Execute the page's actual tab resolution without requiring a DOM or JSX transform.
function resolveTab(tab) {
    const selection = source.match(/const VALID_TABS = [\s\S]*?const viewMode = [^;]+;/);
    expect(selection).not.toBeNull();
    return vm.runInNewContext(`${selection[0]}\nviewMode;`, {
        searchParams: new URLSearchParams(tab === null ? '' : { tab })
    });
}

describe('My Space without the communities tab', () => {
    test.each(['profile', 'minigames', 'social', 'messages', 'leaderboard'])(
        'preserves the %s tab', tab => {
            expect(resolveTab(tab)).toBe(tab);
            expect(source).toContain(`id: '${tab}'`);
        }
    );

    test.each(['communities', 'unknown', null])('falls back to profile for %s', tab => {
        expect(resolveTab(tab)).toBe('profile');
    });

    test('removes the community UI, data, polling hooks and local vote storage', () => {
        expect(source).not.toMatch(/COMMUNITIES|CommunitiesView|CommunityCard|useTokenPrices|useTokenInfo|useTokenHolders|useVotes|community_votes|community_voted|dashboard\.community\.|tabs\.communities/);
        expect(source).not.toMatch(/id: 'communities'|viewMode === 'communities'/);
        expect(source).toContain('<UserAvatar');
        expect(source).toContain('<SocialFeedView');
        expect(source).toContain('<DMView');
        expect(source).toContain('<MiniGamesPage');
    });

    test('removes unused translations while retaining other community features', () => {
        const translations = ['en', 'vi', 'zh', 'ru', 'ko', 'id'].map(lang => fs.readFileSync(path.join(root, 'dashboard/xBot/src/i18n', lang + '.js'), 'utf8')).join('\n');
        expect(translations).not.toMatch(/^\s+community: \{/m);
        expect(translations).not.toMatch(/tabs: \{ communities:/);
        expect(translations).toContain('groupCommunity:');
        expect(translations).toContain('registeredCommunities:');
    });
});
