// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import en from './en';

const loaders = {
    vi: () => import('./vi'),
    zh: () => import('./zh'),
    ko: () => import('./ko'),
    ru: () => import('./ru'),
    id: () => import('./id'),
};

const marketLabels = {
    en: ['Markets', 'Automatic delivery is off.', 'Send alerts to the main chat', 'Read only. Trading and transfers are disabled.'],
    vi: ['Thị trường', 'Tính năng gửi cảnh báo đang tắt.', 'Gửi cảnh báo vào nhóm chính', 'Chỉ xem. Giao dịch và chuyển tiền đang tắt.'],
    zh: ['市场', '自动通知已关闭。', '发送至主聊天', '只读。交易和转账已停用。'],
    ko: ['시장', '자동 알림이 꺼져 있습니다.', '기본 채팅에 알림 전송', '읽기 전용. 거래 및 이체가 비활성화되었습니다.'],
    ru: ['Рынки', 'Автоотправка отключена.', 'Отправлять в основной чат', 'Только просмотр. Торговля и переводы отключены.'],
    id: ['Pasar', 'Pengiriman otomatis nonaktif.', 'Kirim ke obrolan utama', 'Hanya baca. Perdagangan dan transfer dinonaktifkan.'],
};
const nineRouterLabels = {
    en: ['Models & pool', 'Refresh', 'Loading…', 'Shared pool', 'Private providers', 'Configured (not a connectivity check)', 'Disabled', 'Temporarily unavailable', 'Shared requests use the owner-funded pool. Private credentials stay isolated. Token estimates remain charged when usage is unavailable.', 'Daily requests', 'Charged tokens', 'Usage day; resets at midnight', 'Owner: aggregate usage', 'Search models', 'No available models'],
    vi: ['Model & pool', 'Làm mới', 'Đang tải…', 'Pool dùng chung', 'Provider riêng', 'Đã cấu hình (chưa kiểm tra kết nối)', 'Đã tắt', 'Tạm thời không khả dụng', 'Yêu cầu dùng chung sử dụng pool do chủ bot tài trợ. Thông tin đăng nhập riêng được cách ly. Token ước tính vẫn được tính khi thiếu usage.', 'Yêu cầu mỗi ngày', 'Token đã tính', 'Ngày sử dụng; đặt lại lúc nửa đêm', 'Chủ bot: tổng sử dụng', 'Tìm model', 'Không có model khả dụng'],
    zh: ['模型与共享池', '刷新', '加载中…', '共享池', '私人供应商', '已配置（未检查连接）', '已禁用', '暂时不可用', '共享请求使用所有者资助的池。私人凭据保持隔离。缺少用量时保留预估令牌计费。', '每日请求', '计费令牌', '用量日期；午夜重置', '所有者：总用量', '搜索模型', '没有可用模型'],
    ko: ['모델 및 공유 풀', '새로고침', '로딩 중…', '공유 풀', '개인 공급자', '설정됨 (연결 확인 아님)', '비활성화', '일시적으로 사용 불가', '공유 요청은 소유자 지원 풀을 사용합니다. 개인 자격 증명은 격리됩니다. 사용량이 없으면 예상 토큰이 청구됩니다.', '일일 요청', '청구 토큰', '사용 날짜; 자정 초기화', '소유자: 총 사용량', '모델 검색', '사용 가능한 모델 없음'],
    ru: ['Модели и пул', 'Обновить', 'Загрузка…', 'Общий пул', 'Личные провайдеры', 'Настроено (соединение не проверено)', 'Отключено', 'Временно недоступно', 'Общие запросы оплачивает владелец. Личные учётные данные изолированы. Без данных об использовании сохраняется расчётная плата токенов.', 'Запросы за день', 'Учтённые токены', 'Дата использования; сброс в полночь', 'Владелец: общее использование', 'Поиск моделей', 'Нет доступных моделей'],
    id: ['Model & pool', 'Segarkan', 'Memuat…', 'Pool bersama', 'Penyedia pribadi', 'Dikonfigurasi (koneksi belum diperiksa)', 'Dinonaktifkan', 'Sementara tidak tersedia', 'Permintaan bersama menggunakan pool yang didanai pemilik. Kredensial pribadi terisolasi. Estimasi token tetap dihitung jika penggunaan tidak tersedia.', 'Permintaan harian', 'Token terhitung', 'Tanggal penggunaan; reset tengah malam', 'Pemilik: total penggunaan', 'Cari model', 'Tidak ada model tersedia']
};
const nineRouterKeys = ['models', 'refresh', 'loading', 'shared', 'private', 'configured', 'disabled', 'unavailable', 'privacy', 'requests', 'tokens', 'reset', 'aggregate', 'search', 'empty'];
function translation(lang, data) {
    const [markets, alertsOffline, alertsUseMain, readOnlyTrading] = marketLabels[lang];
    const nineRouter = Object.fromEntries(nineRouterKeys.map((key, i) => [key, nineRouterLabels[lang][i]]));
    return { ...data, dashboard: { ...data.dashboard, markets, alertsOffline, alertsUseMain, readOnlyTrading, nineRouter } };
}

const bundledLocales = {
    type: 'backend',
    read(lang, namespace, done) {
        if (!Object.hasOwn(loaders, lang)) return done(null, {});
        loaders[lang]().then(module => done(null, translation(lang, module.default)))
            .catch(error => done(error, false));
    },
};

i18n
    .use(LanguageDetector)
    .use(bundledLocales)
    .use(initReactI18next)
    .init({
        resources: { en: { translation: translation('en', en) } },
        partialBundledLanguages: true,
        load: 'languageOnly',
        fallbackLng: 'en',
        supportedLngs: ['en', 'vi', 'zh', 'ko', 'ru', 'id'],
        nonExplicitSupportedLngs: true,
        ns: ['translation'],
        defaultNS: 'translation',
        interpolation: {
            escapeValue: false,
        },
        detection: {
            order: ['localStorage', 'navigator'],
            caches: ['localStorage'],
            lookupLocalStorage: 'XBOT_dashboard_lang',
        },
    });

export default i18n;
