import type { AuthorFailureReason } from "@/lib/admin-authors-contract";

export const authorsMessages = {
  listTitle: "نویسنده‌ها",
  listDescription:
    "لیست جداگونه‌ی نویسنده‌ها؛ فعال و غیرفعال‌کردن حسابشون با ادمینه.",
  addAuthor: "افزودن نویسنده",
  loading: "در حال دریافت نویسندگان…",
  listError: "دریافت فهرست نویسندگان ممکن نشد.",
  retry: "تلاش دوباره",
  denied: "این بخش فقط برای مدیر در دسترس است.",
  empty: "هنوز نویسنده‌ای ایجاد نشده است.",
  active: "فعال",
  statsTotal: "کل مقاله‌ها",
  statsPublished: "منتشرشده",
  statsDrafts: "پیش‌نویس",
  latestArticle: "آخرین مقاله",
  latestArticleDraft: "پیش‌نویس",
  noArticleYet: "هنوز مقاله‌ای ندارد",
  disabled: "غیرفعال",
  deactivate: "غیرفعال‌سازی",
  deactivateTitle: "غیرفعال‌سازی نویسنده",
  deactivateDescription:
    "حساب نویسنده غیرفعال و نشست‌های فعالش بسته می‌شوند. مقاله‌ها، دیدگاه‌ها و رسانه‌های او حفظ می‌شوند و هر زمان بخواهید می‌توانید دوباره فعالش کنید.",
  deactivateConfirm: "تأیید غیرفعال‌سازی",
  cancel: "انصراف",
  deactivating: "در حال غیرفعال‌سازی…",
  deactivated: "حساب نویسنده غیرفعال شد.",
  deactivatedToast: "نویسنده غیرفعال شد.",
  activate: "فعال‌سازی",
  activateTitle: "فعال‌سازی نویسنده",
  activateDescription:
    "حساب نویسنده دوباره فعال می‌شود و می‌تواند با همان ایمیل و گذرواژه وارد شود.",
  activateConfirm: "تأیید فعال‌سازی",
  activating: "در حال فعال‌سازی…",
  activated: "حساب نویسنده فعال شد.",
  activatedToast: "نویسنده فعال شد.",
  deactivateFailed: "غیرفعال‌سازی نویسنده انجام نشد. دوباره تلاش کنید.",
  createTitle: "افزودن نویسنده",
  createDescription:
    "حساب نویسنده با نام، ایمیل و گذرواژهٔ اولیه ساخته می‌شود. هیچ ایمیل دعوت یا فعال‌سازی فرستاده نمی‌شود.",
  name: "نام",
  email: "ایمیل",
  password: "گذرواژهٔ اولیه",
  passwordHint:
    "دست‌کم ۸ نویسهٔ انگلیسی، شامل حرف، رقم و نماد؛ بدون فاصله. گذرواژه روی سرور پردازش می‌شود و در مرورگر نگه‌داری نمی‌شود.",
  create: "افزودن نویسنده",
  creating: "در حال ایجاد نویسنده…",
  created: "نویسنده ایجاد شد و می‌تواند با همین ایمیل و گذرواژه وارد شود.",
  nameRequired: "نام را وارد کنید.",
  emailRequired: "ایمیل را وارد کنید.",
  emailFormat: "یک ایمیل معتبر وارد کنید.",
  passwordChecklist: {
    length: "دست‌کم ۸ نویسه",
    letter: "یک حرف انگلیسی",
    digit: "یک رقم انگلیسی",
    symbol: "یک نماد مانند ! یا @",
  },
  backToList: "بازگشت به فهرست نویسندگان",
  errors: {
    duplicate: "این ایمیل یا نام کاربری قبلاً استفاده شده است.",
    validation: "اطلاعات واردشده معتبر نیست؛ ورودی‌ها را بررسی کنید.",
    unauthorized: "نشست شما معتبر نیست؛ دوباره وارد شوید.",
    forbidden: "این عملیات برای نقش شما مجاز نیست.",
    "not-found": "این نویسنده پیدا نشد؛ فهرست را دوباره بارگذاری کنید.",
    conflict:
      "این حساب قابل فعال یا غیرفعال‌سازی نیست یا هم‌زمان تغییر کرده است؛ فهرست را دوباره بارگذاری کنید.",
    unavailable: "سامانه در دسترس نیست؛ دوباره تلاش کنید.",
    protocol: "پاسخ سامانه قابل خواندن نبود؛ فهرست را دوباره بارگذاری کنید.",
  } satisfies Record<AuthorFailureReason, string>,
  uncertain:
    "نتیجهٔ عملیات مشخص نیست. پیش از تلاش دوباره، فهرست نویسندگان را بررسی کنید.",
  csrf: "درخواست امنیتی معتبر نبود. صفحه را دوباره بارگذاری کنید.",
};

export function authorErrorMessage(reason: AuthorFailureReason): string {
  return authorsMessages.errors[reason];
}
