'use strict';

const { getPriceAlertSchedulerStatus } = require('../core/executionPolicy');
function running() {
    const status = getPriceAlertSchedulerStatus();
    return status.priceAlertSchedulerEnabled && status.priceAlertSchedulerRunning;
}

module.exports = function registerPriceAlertRoutes({ router, db, ownerGuard, userGroupGuard, log, logGroupActivity, sendGroupAlert }) {
    router.get('/user/alerts', async (req, res) => {
        try {
            const alerts = await db.dbAll('SELECT id, symbol, targetPrice, direction FROM user_price_alerts WHERE userId = ? AND active = 1 ORDER BY id DESC',
                [String(req.dashboardUser.userId)]);
            res.json({ alerts, running: running() });
        } catch { res.status(500).json({ error: 'Unable to load alerts.' }); }
    });

    router.post('/user/alerts', async (req, res) => {
        if (!running()) return res.status(503).json({ error: 'Price alert delivery is disabled.' });
        const userId = String(req.dashboardUser.userId);
        try {
            const { createThresholdAlert } = require('../features/thresholdAlerts');
            const { symbol, direction, targetPrice } = req.body;
            const created = await createThresholdAlert(userId, userId, { symbol, direction, target_price: targetPrice });
            res.status(201).json({ alert: { id: created.id, symbol: created.symbol, direction: created.dir, targetPrice: Number(targetPrice) } });
        } catch (error) {
            if (/^(Invalid |Token not found|Max 5 )/.test(error.message)) return res.status(400).json({ error: error.message });
            res.status(503).json({ error: 'Unable to create alert.' });
        }
    });

    router.delete('/user/alerts/:id', async (req, res) => {
        try {
            const result = await db.dbRun('UPDATE user_price_alerts SET active = 0 WHERE userId = ? AND id = ? AND active = 1',
                [String(req.dashboardUser.userId), req.params.id]);
            if (!result.changes) return res.status(404).json({ error: 'Alert not found.' });
            res.json({ success: true });
        } catch { res.status(500).json({ error: 'Unable to delete alert.' }); }
    });

    router.get('/owner/alerts', ownerGuard, async (_req, res) => {
        try {
            const [alerts, groups] = await Promise.all([db.listAllPriceAlertTokens(), db.listGroupProfiles()]);
            res.json({ alerts, groups: groups.map(({ chatId, title }) => ({ chatId, title })), running: running() });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    router.post('/owner/alerts', ownerGuard, async (req, res) => {
        try {
            const { chatId, tokenAddress, tokenLabel, intervalSeconds } = req.body;
            if (!chatId || typeof tokenAddress !== 'string' || !tokenAddress.trim() || typeof tokenLabel !== 'string' || !tokenLabel.trim()) {
                return res.status(400).json({ error: 'Choose a group, token and label.' });
            }
            const groups = await db.listGroupProfiles();
            if (!groups.some(g => String(g.chatId) === String(chatId))) {
                return res.status(404).json({ error: 'Unknown group.' });
            }
            if ((await db.listPriceAlertTokens(chatId)).length >= 3) {
                return res.status(400).json({ error: 'Maximum 3 tokens per group' });
            }
            if (!await db.getPriceAlertTarget(chatId) && !(await db.listFeatureTopics(chatId, 'price')).length) {
                if (req.body.useMainChat !== true) return res.status(400).json({ error: 'Choose a delivery target for this group.' });
                await db.setPriceAlertTarget(chatId, null);
            }
            const token = await db.upsertPriceAlertToken(chatId, {
                tokenAddress, tokenLabel, intervalSeconds: intervalSeconds || 300, chainIndex: 196, chainShortName: 'xlayer'
            });
            if (!token) throw new Error('Could not create alert.');
            res.json({ success: true, id: token.id, token });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    router.put('/owner/alerts/:id', ownerGuard, async (req, res) => {
        try {
            const row = await db.findPriceAlertById(req.params.id);
            if (!row) return res.status(404).json({ error: 'Alert not found.' });
            const patch = {};
            for (const key of ['enabled', 'intervalSeconds', 'tokenLabel']) {
                if (req.body[key] !== undefined) patch[key] = req.body[key];
            }
            if (!Object.keys(patch).length) return res.status(400).json({ error: 'Empty update.' });
            const token = await db.updatePriceAlertToken(row.chatId, row.id, patch);
            if (!token) return res.status(404).json({ error: 'Alert not found.' });
            res.json({ success: true, token });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    router.delete('/owner/alerts/:id', ownerGuard, async (req, res) => {
        try {
            const row = await db.findPriceAlertById(req.params.id);
            if (!row || !await db.deletePriceAlertToken(row.chatId, row.id)) {
                return res.status(404).json({ error: 'Alert not found.' });
            }
            await db.deleteAllPriceAlertMedia(row.id, row.chatId);
            await db.deleteAllPriceAlertTitles(row.id, row.chatId);
            res.json({ success: true });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    // List price alert tokens for a group
    router.get('/user/groups/:chatId/price-alerts', userGroupGuard, async (req, res) => {
        try {
            const chatId = req.groupChatId;
            const tokens = await db.listPriceAlertTokens(chatId);
            const target = await db.getPriceAlertTarget(chatId);
            // Enrich with title/media counts
            const enriched = await Promise.all(tokens.map(async t => {
                const [titleCount, mediaCount] = await Promise.all([
                    db.countPriceAlertTitles(t.id, chatId).catch(() => 0),
                    db.countPriceAlertMedia(t.id, chatId).catch(() => 0),
                ]);
                return { ...t, titleCount, mediaCount };
            }));
            const topics = await db.listFeatureTopics(chatId, 'price');
            res.json({ tokens: enriched, target, hasTarget: Boolean(target || topics.length), running: running() });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Add a new price alert token
    router.post('/user/groups/:chatId/price-alerts', userGroupGuard, async (req, res) => {
        try {
            const chatId = req.groupChatId;
            const { tokenAddress, tokenLabel, chainIndex, chainShortName, intervalSeconds } = req.body;
            if (typeof tokenAddress !== 'string' || !tokenAddress.trim()) return res.status(400).json({ error: 'tokenAddress required' });
            // Check limit (max 3 tokens per group)
            const existing = await db.listPriceAlertTokens(chatId);
            if (existing.length >= 3) return res.status(400).json({ error: 'Maximum 3 tokens per group' });
            const token = await db.upsertPriceAlertToken(chatId, {
                tokenAddress, tokenLabel, chainIndex: chainIndex || 196, chainShortName: chainShortName || 'xlayer', intervalSeconds: intervalSeconds || 3600,
            });
            log.info(`Dashboard: User ${req.dashboardUser.userId} added price alert token ${tokenAddress} in ${chatId}`);
            logGroupActivity(chatId, 'price_alert_add', `Added token ${tokenLabel || tokenAddress}`, req.dashboardUser.userId);
            res.json({ success: true, token });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Set price alert target topic — MUST be before /:tokenId routes
    router.put('/user/groups/:chatId/price-alerts/target', userGroupGuard, async (req, res) => {
        try {
            const chatId = req.groupChatId;
            const { topicId } = req.body;
            const target = await db.setPriceAlertTarget(chatId, topicId !== undefined ? topicId : null);
            log.info(`Dashboard: User ${req.dashboardUser.userId} set price alert target in ${chatId} to topic ${topicId}`);
            res.json({ success: true, target });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Delete a custom title — MUST be before /:tokenId routes (has /titles/ static segment)
    router.delete('/user/groups/:chatId/price-alerts/titles/:titleId', userGroupGuard, async (req, res) => {
        try {
            const deleted = await db.deletePriceAlertTitle(req.params.titleId, req.groupChatId);
            if (!deleted) return res.status(404).json({ error: 'Title not found' });
            res.json({ success: true });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Update a price alert token
    router.put('/user/groups/:chatId/price-alerts/:tokenId', userGroupGuard, async (req, res) => {
        try {
            const chatId = req.groupChatId;
            const tokenId = req.params.tokenId;
            const patch = req.body;
            const token = await db.updatePriceAlertToken(chatId, tokenId, patch);
            if (!token) return res.status(404).json({ error: 'Token not found' });
            log.info(`Dashboard: User ${req.dashboardUser.userId} updated price alert token ${tokenId} in ${chatId}`);
            logGroupActivity(chatId, 'price_alert_update', `Updated token #${tokenId}`, req.dashboardUser.userId);
            res.json({ success: true, token });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Delete a price alert token
    router.delete('/user/groups/:chatId/price-alerts/:tokenId', userGroupGuard, async (req, res) => {
        try {
            const chatId = req.groupChatId;
            const tokenId = req.params.tokenId;
            const deleted = await db.deletePriceAlertToken(chatId, tokenId);
            if (!deleted) return res.status(404).json({ error: 'Token not found' });
            // Also clean up associated media and titles
            await db.deleteAllPriceAlertMedia(tokenId, chatId).catch(() => {});
            await db.deleteAllPriceAlertTitles(tokenId, chatId).catch(() => {});
            log.info(`Dashboard: User ${req.dashboardUser.userId} deleted price alert token ${tokenId} in ${chatId}`);
            logGroupActivity(chatId, 'price_alert_delete', `Deleted token #${tokenId}`, req.dashboardUser.userId);
            res.json({ success: true });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // List custom titles for a token
    router.get('/user/groups/:chatId/price-alerts/:tokenId/titles', userGroupGuard, async (req, res) => {
        try {
            const chatId = req.groupChatId;
            const titles = await db.listPriceAlertTitles(req.params.tokenId, chatId);
            res.json({ titles });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Add a custom title
    router.post('/user/groups/:chatId/price-alerts/:tokenId/titles', userGroupGuard, async (req, res) => {
        try {
            const chatId = req.groupChatId;
            const { title } = req.body;
            if (!title?.trim()) return res.status(400).json({ error: 'title required' });
            if (!await db.getPriceAlertToken(chatId, req.params.tokenId)) return res.status(404).json({ error: 'Token not found' });
            const count = await db.countPriceAlertTitles(req.params.tokenId, chatId);
            if (count >= 44) return res.status(400).json({ error: 'Maximum 44 titles' });
            const result = await db.addPriceAlertTitle(req.params.tokenId, chatId, title.trim());
            res.json({ success: true, title: result });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Trigger immediate price alert send
    router.post('/user/groups/:chatId/price-alerts/:tokenId/send-now', userGroupGuard, async (req, res) => {
        try {
            const chatId = req.groupChatId;
            const tokenId = req.params.tokenId;
            const token = await db.getPriceAlertToken(chatId, tokenId);
            if (!token) return res.status(404).json({ error: 'Token not found' });
            if (!running() || !sendGroupAlert) return res.status(503).json({ error: 'Price alert delivery is disabled.' });
            const result = await sendGroupAlert(token);
            if (!result.succeeded) {
                if (result.failureClass === 'busy') return res.status(409).json({ error: 'Delivery already in progress.' });
                return res.status(502).json({ error: 'No messages delivered. Check the target and Telegram permissions.' });
            }
            logGroupActivity(chatId, 'price_alert_send', 'Sent alert #' + tokenId, req.dashboardUser.userId);
            res.json({ success: true, sent: result.succeeded, failed: result.failed });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // List media for a token
    router.get('/user/groups/:chatId/price-alerts/:tokenId/media', userGroupGuard, async (req, res) => {
        try {
            const media = await db.listPriceAlertMedia(req.params.tokenId, req.groupChatId);
            res.json({ media });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Add media attachment (fileId or URL)
    router.post('/user/groups/:chatId/price-alerts/:tokenId/media', userGroupGuard, async (req, res) => {
        try {
            const chatId = req.groupChatId;
            const { mediaType, fileId } = req.body;
            if (!fileId?.trim()) return res.status(400).json({ error: 'fileId required' });
            if (!await db.getPriceAlertToken(chatId, req.params.tokenId)) return res.status(404).json({ error: 'Token not found' });
            const count = await db.countPriceAlertMedia(req.params.tokenId, chatId);
            if (count >= 44) return res.status(400).json({ error: 'Maximum 44 media items' });
            const result = await db.addPriceAlertMedia(req.params.tokenId, chatId, mediaType || 'photo', fileId.trim());
            res.json({ success: true, media: result });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Delete a single media item — MUST be before /:tokenId routes
    router.delete('/user/groups/:chatId/price-alerts/media/:mediaId', userGroupGuard, async (req, res) => {
        try {
            const deleted = await db.deletePriceAlertMedia(req.params.mediaId, req.groupChatId);
            if (!deleted) return res.status(404).json({ error: 'Media not found' });
            res.json({ success: true });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });
};
