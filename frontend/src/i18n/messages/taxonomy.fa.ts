import type { TaxonomyFailureReason } from "@/lib/taxonomy-contract";

export const taxonomyMessages = {
  title: "دسته‌بندی‌ها و تگ‌ها",
  description: "ساختن، ویرایش نام و حذف دسته‌بندی‌ها و برچسب‌های مقاله‌ها.",
  navigation: "مدیریت دسته‌بندی‌ها و تگ‌ها",
  categories: "دسته‌بندی‌ها",
  tags: "تگ‌ها",
  categoriesName: "نام دسته‌بندی",
  tagsName: "نام تگ",
  nameHint: "فاصله‌های ابتدا و انتهای نام حذف می‌شوند.",
  add: "افزودن",
  addCategories: "افزودن دسته‌بندی",
  addTags: "افزودن تگ",
  slugHint: "نشانی (اسلاگ) خودکار و فقط از کلمه‌های انگلیسی نام ساخته می‌شود؛ نام فارسی به‌تنهایی نشانی موقت می‌گیرد، پس برای نشانی خوانا نام انگلیسی هم در نام بیاورید.",
  adding: "در حال افزودن…",
  loading: "در حال دریافت فهرست…",
  loadError: "دریافت فهرست ممکن نشد.",
  retry: "تلاش دوباره",
  empty: "موردی برای نمایش وجود ندارد.",
  delete: "حذف",
  edit: "ویرایش نام",
  saveEdit: "ذخیره‌ی نام تازه",
  savingEdit: "در حال ذخیره…",
  cancelEdit: "انصراف",
  renamedCategories: "نام دسته‌بندی تغییر کرد.",
  renamedTags: "نام برچسب تغییر کرد.",
  renameHint:
    "با تغییر نام، نشانی (اسلاگ) آن هم از نام تازه ساخته می‌شود؛ مقاله‌های متصل سر جایشان می‌مانند.", 
  deleteTitleCategories: "حذف دسته‌بندی",
  deleteTitleTags: "حذف تگ",
  deleteDescription:
    "اگر این مورد در مقاله‌ای استفاده شده باشد حذف نمی‌شود. آیا از حذف آن مطمئن هستید؟",
  deleteConfirm: "تأیید حذف",
  cancel: "انصراف",
  deleting: "در حال حذف…",
  createdCategories: "دسته‌بندی ایجاد شد.",
  createdTags: "تگ ایجاد شد.",
  deletedCategories: "دسته‌بندی حذف شد.",
  deletedTags: "تگ حذف شد.",
  nameRequired: "نام را وارد کنید.",
  errors: {
    duplicate: "این نام یا نشانی آن قبلاً ثبت شده است؛ یک نام دیگر انتخاب کنید.",
    "in-use":
      "این مورد در یک یا چند مقاله استفاده شده است و حذف نمی‌شود. اول آن را از مقاله‌ها بردارید، بعد حذف کنید.",
    validation: "نام واردشده معتبر نیست.",
    unauthorized: "نشست شما معتبر نیست؛ دوباره وارد شوید.",
    forbidden: "این عملیات برای نقش شما مجاز نیست.",
    "not-found": "این مورد پیدا نشد؛ فهرست را دوباره بارگذاری کنید.",
    unavailable: "سامانه در دسترس نیست؛ دوباره تلاش کنید.",
    protocol: "پاسخ سامانه قابل خواندن نبود؛ دوباره تلاش کنید.",
  } satisfies Record<TaxonomyFailureReason, string>,
  uncertain:
    "نتیجهٔ عملیات مشخص نیست. پیش از تلاش دوباره، فهرست را دوباره بارگذاری کنید.",
  csrf: "درخواست امنیتی معتبر نبود. صفحه را دوباره بارگذاری کنید.",
};

export function taxonomyErrorMessage(reason: TaxonomyFailureReason): string {
  return taxonomyMessages.errors[reason];
}
