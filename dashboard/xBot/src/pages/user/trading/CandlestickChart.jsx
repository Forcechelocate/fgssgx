// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import api from '@/api/client';
import { Loader2, BarChart3 } from 'lucide-react';
import { formatPrice, formatLargeNum } from './shared';

export default function CandlestickChart({ chainIndex, tokenAddress, symbol }) {
    const { t } = useTranslation();
    const [candles, setCandles] = useState([]);
    const [loading, setLoading] = useState(false);
    const [bar, setBar] = useState('1H');
    const [hoveredIdx, setHoveredIdx] = useState(null);
    const svgRef = useRef(null);
    const BARS = ['5m', '15m', '1H', '4H', '1D'];
    const limits = { '5m': 24, '15m': 24, '1H': 24, '4H': 24, '1D': 24 };

    useEffect(() => {
        if (!tokenAddress || tokenAddress === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee') { setCandles([]); return; }
        setLoading(true);
        api.getCandles(chainIndex, tokenAddress, bar, limits[bar] || 48)
            .then(res => {
                const data = (res.data || []).map(c => {
                    const arr = Array.isArray(c) ? c : [c.ts || c.time, c.open, c.high, c.low, c.close, c.volume];
                    return { t: Number(arr[0]), o: Number(arr[1]), h: Number(arr[2]), l: Number(arr[3]), c: Number(arr[4]), v: Number(arr[5] || 0) };
                }).filter(c => c.h > 0).reverse();
                setCandles(data);
            }).catch(() => {}).finally(() => setLoading(false));
    }, [chainIndex, tokenAddress, bar]);

    if (!tokenAddress || tokenAddress === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee') return null;

    // Chart dimensions
    const PRICE_AXIS_W = 16;
    const chartW = 100;
    const totalW = chartW + PRICE_AXIS_W;
    const candleAreaH = 180;
    const volumeAreaH = 40;
    const chartH = candleAreaH + volumeAreaH;

    const maxH = candles.length ? Math.max(...candles.map(c => c.h)) : 0;
    const minL = candles.length ? Math.min(...candles.map(c => c.l)) : 0;
    const pricePad = (maxH - minL) * 0.05 || 0.0001;
    const priceMax = maxH + pricePad;
    const priceMin = minL - pricePad;
    const priceRange = priceMax - priceMin || 1;
    const maxVol = candles.length ? Math.max(...candles.map(c => c.v)) : 1;
    const barW = candles.length > 0 ? chartW / candles.length : 2;

    const priceToY = (p) => ((priceMax - p) / priceRange) * candleAreaH;
    const volToH = (v) => maxVol > 0 ? (v / maxVol) * (volumeAreaH * 0.8) : 0;

    // Grid lines (5 levels)
    const gridLevels = Array.from({ length: 5 }, (_, i) => priceMin + (priceRange * (i + 0.5)) / 5);

    // Current price info
    const lastCandle = candles[candles.length - 1];
    const firstCandle = candles[0];
    const priceChange = lastCandle && firstCandle ? ((lastCandle.c - firstCandle.o) / firstCandle.o) * 100 : 0;
    const hovered = hoveredIdx !== null ? candles[hoveredIdx] : null;

    // Close-price line path
    const closePath = candles.length >= 2
        ? candles.map((c, i) => `${i === 0 ? 'M' : 'L'}${i * barW + barW / 2},${priceToY(c.c)}`).join(' ')
        : '';
    const gradientPath = closePath
        ? `${closePath} L${(candles.length - 1) * barW + barW / 2},${candleAreaH} L${barW / 2},${candleAreaH} Z`
        : '';

    return (
        <div className="glass-card relative">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-purple-500 via-indigo-500 to-violet-500 rounded-t-2xl" />
            {/* Header */}
            <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2">
                <BarChart3 size={14} className="text-purple-400" />
                <span className="text-xs font-bold text-surface-100">{symbol}</span>
                {lastCandle && (
                    <>
                        <span className="text-sm font-bold text-surface-100 ml-1">{formatPrice(lastCandle.c)}</span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${priceChange >= 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                            {priceChange >= 0 ? '+' : ''}{priceChange.toFixed(2)}%
                        </span>
                    </>
                )}
                <div className="flex-1" />
                <div className="flex bg-surface-800/60 rounded-lg p-0.5 border border-white/[0.06]">
                    {BARS.map(b => (
                        <button key={b} onClick={() => setBar(b)}
                            className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all ${b === bar ? 'bg-purple-500/25 text-purple-400 shadow-sm' : 'text-surface-200/30 hover:text-surface-200/60'}`}>
                            {b}
                        </button>
                    ))}
                </div>
            </div>

            {/* OHLCV Tooltip */}
            <div className="px-4 py-1.5 flex gap-4 text-[10px] min-h-[24px] border-b border-white/[0.03]">
                {hovered ? (
                    <>
                        <span className="text-surface-200/30">
                            {new Date(hovered.t).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className="text-surface-200/40">O <b className="text-surface-100">{formatPrice(hovered.o)}</b></span>
                        <span className="text-surface-200/40">H <b className="text-emerald-400">{formatPrice(hovered.h)}</b></span>
                        <span className="text-surface-200/40">L <b className="text-red-400">{formatPrice(hovered.l)}</b></span>
                        <span className="text-surface-200/40">C <b className="text-surface-100">{formatPrice(hovered.c)}</b></span>
                        <span className="text-surface-200/40">V <b className="text-blue-400">{formatLargeNum(hovered.v)}</b></span>
                    </>
                ) : (
                    <span className="text-surface-200/15 text-[9px]">{t('dashboard.trading.hoverChart', 'Hover over chart for OHLCV data')}</span>
                )}
            </div>

            {/* Chart Area */}
            <div className="pb-2">
                {loading ? (
                    <div className="h-[260px] flex items-center justify-center"><Loader2 size={16} className="animate-spin text-surface-200/20" /></div>
                ) : candles.length < 2 ? (
                    <div className="h-[260px] flex items-center justify-center text-[11px] text-surface-200/20">{t('dashboard.trading.noChartDataAvailable', 'No chart data available')}</div>
                ) : (
                    <div className="relative flex">
                        {/* SVG Chart — candles only, no text */}
                        <div className="flex-1 min-w-0">
                            <svg ref={svgRef} viewBox={`0 0 ${chartW} ${chartH}`} preserveAspectRatio="none" className="w-full h-[260px] block" onMouseLeave={() => setHoveredIdx(null)}
                                style={{ cursor: hoveredIdx !== null ? 'crosshair' : 'default' }}>
                                <defs>
                                    <linearGradient id="closeGrad" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor={priceChange >= 0 ? '#34d399' : '#f87171'} stopOpacity="0.15" />
                                        <stop offset="100%" stopColor={priceChange >= 0 ? '#34d399' : '#f87171'} stopOpacity="0" />
                                    </linearGradient>
                                </defs>

                                {/* Grid lines */}
                                {gridLevels.map((price, i) => {
                                    const y = priceToY(price);
                                    return <line key={i} x1={0} y1={y} x2={chartW} y2={y} stroke="rgba(255,255,255,0.04)" strokeWidth={0.3} />;
                                })}

                                {/* Volume separator line */}
                                <line x1={0} y1={candleAreaH} x2={chartW} y2={candleAreaH} stroke="rgba(255,255,255,0.06)" strokeWidth={0.3} />

                                {/* Gradient fill under close line */}
                                {gradientPath && <path d={gradientPath} fill="url(#closeGrad)" />}

                                {/* Close price line */}
                                {closePath && <path d={closePath} fill="none" stroke={priceChange >= 0 ? '#34d399' : '#f87171'} strokeWidth={0.4} strokeOpacity={0.3} />}

                                {/* Volume bars */}
                                {candles.map((c, i) => {
                                    const x = i * barW + barW * 0.025;
                                    const w = barW * 0.95;
                                    const h = volToH(c.v);
                                    const isGreen = c.c >= c.o;
                                    return (
                                        <rect key={`v${i}`} x={x} y={candleAreaH + volumeAreaH - h} width={w} height={h}
                                            fill={isGreen ? 'rgba(52,211,153,0.2)' : 'rgba(248,113,113,0.2)'} rx={0.3} />
                                    );
                                })}

                                {/* Candle bodies + wicks */}
                                {candles.map((c, i) => {
                                    const x = i * barW + barW * 0.025;
                                    const w = barW * 0.95;
                                    const isGreen = c.c >= c.o;
                                    const bodyTop = priceToY(Math.max(c.o, c.c));
                                    const bodyBot = priceToY(Math.min(c.o, c.c));
                                    const wickTop = priceToY(c.h);
                                    const wickBot = priceToY(c.l);
                                    const color = isGreen ? '#34d399' : '#f87171';
                                    const bodyH = Math.max(bodyBot - bodyTop, 1.5);
                                    return (
                                        <g key={i}>
                                            <line x1={x + w / 2} y1={wickTop} x2={x + w / 2} y2={wickBot} stroke={color} strokeWidth={1.0} />
                                            <rect x={x} y={bodyTop} width={w} height={bodyH} fill={color} rx={0.4}
                                                stroke={color} strokeWidth={0.2} opacity={isGreen ? 0.95 : 0.9} />
                                        </g>
                                    );
                                })}

                                {/* Hover hit areas */}
                                {candles.map((c, i) => (
                                    <rect key={`hit${i}`} x={i * barW} y={0} width={barW} height={chartH}
                                        fill="transparent" onMouseEnter={() => setHoveredIdx(i)} />
                                ))}

                                {/* Crosshair on hover */}
                                {hovered && hoveredIdx !== null && (
                                    <>
                                        <line x1={hoveredIdx * barW + barW / 2} y1={0} x2={hoveredIdx * barW + barW / 2} y2={chartH}
                                            stroke="rgba(255,255,255,0.15)" strokeWidth={0.3} strokeDasharray="1,1" />
                                        <line x1={0} y1={priceToY(hovered.c)} x2={chartW} y2={priceToY(hovered.c)}
                                            stroke="rgba(255,255,255,0.15)" strokeWidth={0.3} strokeDasharray="1,1" />
                                    </>
                                )}

                                {/* Current price line */}
                                {lastCandle && (
                                    <line x1={0} y1={priceToY(lastCandle.c)} x2={chartW} y2={priceToY(lastCandle.c)}
                                        stroke={priceChange >= 0 ? '#34d399' : '#f87171'} strokeWidth={0.3} strokeDasharray="0.8,0.8" strokeOpacity={0.5} />
                                )}
                            </svg>
                        </div>

                        {/* Price Axis — HTML overlay (won't be stretched) */}
                        <div className="w-[60px] flex-shrink-0 relative h-[260px]">
                            {gridLevels.map((price, i) => {
                                const pct = ((priceMax - price) / priceRange) * (candleAreaH / chartH) * 100;
                                return (
                                    <span key={i} className="absolute right-1 text-[9px] text-surface-200/25 font-mono leading-none"
                                        style={{ top: `${pct}%`, transform: 'translateY(-50%)' }}>
                                        {formatPrice(price)}
                                    </span>
                                );
                            })}
                            {/* Hover price tag */}
                            {hovered && hoveredIdx !== null && (() => {
                                const pct = ((priceMax - hovered.c) / priceRange) * (candleAreaH / chartH) * 100;
                                return (
                                    <span className="absolute right-1 text-[9px] font-mono font-bold leading-none px-1 py-0.5 rounded"
                                        style={{
                                            top: `${pct}%`, transform: 'translateY(-50%)',
                                            background: hovered.c >= hovered.o ? '#34d399' : '#f87171', color: '#fff'
                                        }}>
                                        {formatPrice(hovered.c)}
                                    </span>
                                );
                            })()}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
