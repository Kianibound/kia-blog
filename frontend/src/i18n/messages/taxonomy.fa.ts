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
  slugHint: "نام فارسی رو بنویس؛ اگه نشانی انگلیسی خوانا می‌خوای، اسلاگ رو هم پر کن (مثل backend). خالی بذاری خودکار ساخته می‌شه.",
  slugLabel: "اسلاگ انگلیسی (اختیاری)",
  slugFieldHint: "فقط حرف کوچک انگلیسی، عدد و خط تیره؛ مثل backend یا nest-js. خالی یعنی ساخت خودکار.",
  slugInvalid: "اسلاگ باید فقط حرف کوچک انگلیسی، عدد و خط تیره داشته باشد؛ مثل backend.",
  adding: "در حال افزودن…",
  loading: "در حال دریافت فهرست…",
  loadError: "دریافت فهرست ممکن نشد.",
  retry: "تلاش دوباره",
  empty: "موردی برای نمایش وجود ندارد.",
  delete: "حذف",
  edit: "ویرایش",
  saveEdit: "ذخیره‌ی تغییرات",
  savingEdit: "در حال ذخیره…",
  cancelEdit: "انصراف",
  renamedCategories: "دسته‌بندی به‌روز شد.",
  renamedTags: "برچسب به‌روز شد.",
  renameHint:
    "اگه اسلاگ تازه بدی، نشانی عوض می‌شه و نشانی قبلی خودکار به نشانی تازه هدایت می‌شه؛ مقاله‌های متصل سر جایشان می‌مانند.",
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
