// free signals: https://194-242-56-10.sslip.io/m/gh
'use strict';

module.exports = function registerMarketRefresh(deps) {
    const { cbRouter, bot, log } = deps;
    const refresh = (name, command) => async (query, params, ctx) => {
        try {
            const message = query.message;
            if (!message?.chat || !query.from) throw new Error('Missing message context');
            const arg = name === 'gas' ? '' : String(params);
            if (name === 'portfolio' && !/^0x[0-9a-f]{40}$/i.test(arg)) throw new Error('Invalid address');
            const text = '/' + name + (arg ? ' ' + arg : '');
            const msg = { chat: message.chat, from: query.from, message_id: message.message_id,
                message_thread_id: message.message_thread_id, text };
            await command.handler(msg, [text, arg], deps);
            await bot.answerCallbackQuery(ctx.queryId);
        } catch (err) {
            log.child('MarketRefresh').error(err.message);
            await bot.answerCallbackQuery(ctx.queryId, { text: '❌ Error' }).catch(() => {});
        }
    };
    cbRouter.on('gas_refresh', refresh('gas', require('../../commands/gas')));
    cbRouter.onPrefix('portfolio_refresh:', refresh('portfolio', require('../../commands/portfolio')));
};
