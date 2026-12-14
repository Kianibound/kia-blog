import type { AuthorFailureReason } from "@/lib/admin-authors-contract";

export const usersMessages = {
  title: "کاربرها",
  description: "همه‌ی حساب‌های بلاگ؛ مسدودکردن و حذف فقط برای کاربرهای عادیه.",
  loading: "در حال دریافت کاربرها…",
  listError: "دریافت فهرست کاربرها ممکن نشد.",
  retry: "تلاش دوباره",
  denied: "این بخش فقط برای مدیر در دسترس است.",
  empty: "کاربری با این فیلتر وجود ندارد.",
  filterLabel: "فیلتر نقش کاربرها",
  filters: {
    all: "همه",
    ADMIN: "ادمین",
    AUTHOR: "نویسنده",
    USER: "کاربر عادی",
  },
  roles: {
    ADMIN: "ادمین",
    AUTHOR: "نویسنده",
    USER: "کاربر عادی",
  },
  active: "فعال",
  blocked: "مسدود",
  disabled: "غیرفعال",
  joined: "عضویت:",
  block: "مسدود کردن",
  unblock: "رفع مسدودی",
  remove: "حذف",
  cancel: "انصراف",
  blockTitle: "مسدود کردن کاربر",
  blockDescription:
    "حساب کاربر مسدود و نشست‌های فعالش بسته می‌شوند و دیگر نمی‌تواند وارد شود. دیدگاه‌ها و بوکمارک‌هایش حفظ می‌شوند و هر زمان بخواهید می‌توانید رفع مسدودی کنید.",
  blockConfirm: "تأیید مسدود کردن",
  blocking: "در حال مسدود کردن…",
  blockedNotice: "حساب کاربر مسدود شد.",
  blockedToast: "کاربر مسدود شد.",
  unblockTitle: "رفع مسدودی کاربر",
  unblockDescription:
    "مسدودی حساب کاربر برداشته می‌شود و می‌تواند دوباره با همان ایمیل و گذرواژه وارد شود.",
  unblockConfirm: "تأیید رفع مسدودی",
  unblocking: "در حال رفع مسدودی…",
  unblockedNotice: "مسدودی حساب کاربر برداشته شد.",
  unblockedToast: "مسدودی کاربر برداشته شد.",
  removeTitle: "حذف کاربر",
  removeConfirm: "تأیید حذف",
  removing: "در حال حذف…",
  removedNotice: "حساب کاربر حذف شد.",
  removedToast: "کاربر حذف شد.",
  paginationLabel: "صفحه‌بندی کاربرها",
  errors: {
    duplicate: "این ایمیل یا نام کاربری قبلاً استفاده شده است.",
    validation: "اطلاعات واردشده معتبر نیست؛ ورودی‌ها را بررسی کنید.",
    unauthorized: "نشست شما معتبر نیست؛ دوباره وارد شوید.",
    forbidden: "این عملیات برای نقش شما مجاز نیست.",
    "not-found": "این کاربر پیدا نشد؛ فهرست را دوباره بارگذاری کنید.",
    conflict:
      "این حساب قابل مسدودکردن یا حذف نیست یا هم‌زمان تغییر کرده است؛ فهرست را دوباره بارگذاری کنید.",
    unavailable: "سامانه در دسترس نیست؛ دوباره تلاش کنید.",
    protocol: "پاسخ سامانه قابل خواندن نبود؛ فهرست را دوباره بارگذاری کنید.",
  } satisfies Record<AuthorFailureReason, string>,
  uncertain:
    "نتیجهٔ عملیات مشخص نیست. پیش از تلاش دوباره، فهرست کاربرها را بررسی کنید.",
  csrf: "درخواست امنیتی معتبر نبود. صفحه را دوباره بارگذاری کنید.",
};

export function userErrorMessage(reason: AuthorFailureReason): string {
  return usersMessages.errors[reason];
}
