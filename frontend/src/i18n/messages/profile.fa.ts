import type { ProfileFailure } from "@/lib/profile-contract";

export const profileMessages = {
  title: "پروفایل",
  description: "نام نمایشی و عکس حساب کاربری را به‌روز کنید.",
  update: "به‌روزرسانی عکس پروفایل",
  none: "بدون عکس پروفایل",
  preview: "پیش‌نمایش عکس تازه",
  selected: "تصویر انتخاب‌شده هنوز ذخیره نشده است.",
  fileLabel: "فایل عکس پروفایل",
  help: "فرمت‌های مجاز: PNG، JPEG و WebP؛ حداکثر اندازه: ۵ مگابایت.",
  save: "ذخیرهٔ عکس پروفایل",
  saving: "در حال ذخیرهٔ عکس…",
  saved: "عکس پروفایل ذخیره شد.",
  remove: "حذف عکس پروفایل",
  removing: "در حال حذف عکس…",
  removed: "عکس پروفایل حذف شد.",
  conflict:
    "عکس پروفایل همزمان تغییر کرده است. صفحه را دوباره بارگذاری کنید و سپس دوباره تلاش کنید.",
  reload: "بارگذاری دوباره",
  loadError: "دریافت عکس پروفایل ممکن نشد.",
  denied: "این بخش فقط برای نویسندگان در دسترس است.",
  retry: "تلاش دوباره",
  back: "بازگشت به پیشخوان",
  changePhoto: "تغییر عکس پروفایل",
  cancel: "انصراف",
  confirmRemove: "تأیید حذف",
  removeDescription: "عکس پروفایل حذف می‌شود و دیگر کنار نام شما نمایش داده نمی‌شود.",
  displayNameLabel: "نام نمایشی",
  displayNameHint: "همین نام توی ناوبار، باکس نویسنده و کنار نظرها دیده می‌شه؛ مثلاً «احسان».",
  displayNameSave: "ذخیره‌ی نام",
  displayNameSaving: "در حال ذخیره‌ی نام…",
  displayNameSaved: "نام نمایشی ذخیره شد.",
  displayNameInvalid: "نام نمایشی باید بین ۲ تا ۶۰ حرف باشد.",
  usernameLabel: "نام کاربری",
  emailLabel: "ایمیل",
  roleLabel: "نقش",
  roleAdmin: "ادمین",
  roleAuthor: "نویسنده",
  roleUser: "کاربر عادی",
  errors: {
    unauthorized: "نشست شما معتبر نیست؛ دوباره وارد شوید.",
    "not-found": "حساب شما پیدا نشد؛ دوباره وارد شوید.",
    conflict:
      "عکس پروفایل همزمان تغییر کرده است. صفحه را دوباره بارگذاری کنید و سپس دوباره تلاش کنید.",
    "too-large": "حجم تصویر باید کمتر از ۵ مگابایت باشد.",
    invalid: "فقط تصویر PNG، JPEG یا WebP مجاز است.",
    unavailable: "سامانه در دسترس نیست؛ دوباره تلاش کنید.",
    protocol: "پاسخ سامانه قابل خواندن نبود؛ صفحه را دوباره بارگذاری کنید.",
  } satisfies Record<ProfileFailure, string>,
  changePasswordTitle: "تغییر رمز عبور",
  currentPasswordLabel: "رمز فعلی",
  newPasswordLabel: "رمز تازه",
  confirmPasswordLabel: "تکرار رمز تازه",
  newPasswordHint:
    "دست‌کم ۸ نویسه، شامل حرف انگلیسی، رقم انگلیسی و نماد؛ بدون فاصله یا نویسهٔ فارسی و غیرانگلیسی.",
  changePasswordSave: "تغییر رمز عبور",
  changePasswordSaving: "در حال تغییر رمز…",
  changePasswordSaved:
    "رمز عبور عوض شد. بقیه‌ی نشست‌ها بسته شدن و همین نشست فعال می‌مونه.",
  changePasswordWrongCurrent: "رمز فعلی درست نیست؛ دوباره چک کن.",
  changePasswordSame: "رمز تازه باید با رمز فعلی فرق داشته باشه.",
  changePasswordMismatch: "رمز تازه و تکرارش یکی نیستن.",
  changePasswordRateLimited: "تلاش‌ها زیاد شد؛ کمی صبر کن و دوباره تلاش کن.",
  changePasswordFailed: "تغییر رمز انجام نشد؛ دوباره تلاش کن.",
  forgotPassword: "رمز رو فراموش کرده‌ام",
  oauthOnlyPassword:
    "حسابت با Google یا GitHub ساخته شده و هنوز رمز عبور نداره. از لینک زیر با ایمیل برای حسابت رمز بساز تا با ایمیل هم بتونی وارد بشی.",
  setPasswordByEmail: "ساخت رمز عبور با لینک ایمیل",
  csrf: "درخواست امنیتی معتبر نبود. صفحه را دوباره بارگذاری کنید.",
  uncertain:
    "نتیجهٔ تغییر عکس مشخص نیست. پیش از تلاش دوباره، صفحه را دوباره بارگذاری کنید.",
};

export function profileErrorMessage(reason: ProfileFailure): string {
  return profileMessages.errors[reason];
}
