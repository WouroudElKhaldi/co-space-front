// What every CoSpace database needs before anyone can list a space. Used by `db:setup` (the live site) and `db:seed`.

export const CITIES = [
  { slug: "beirut", nameEn: "Beirut", nameAr: "بيروت", lat: 33.8938, lng: 35.5018 },
  { slug: "tripoli", nameEn: "Tripoli", nameAr: "طرابلس", lat: 34.4367, lng: 35.8497 },
  { slug: "byblos", nameEn: "Byblos", nameAr: "جبيل", lat: 34.123, lng: 35.6519 },
  { slug: "batroun", nameEn: "Batroun", nameAr: "البترون", lat: 34.2553, lng: 35.6581 },
  { slug: "saida", nameEn: "Saida", nameAr: "صيدا", lat: 33.5631, lng: 35.3689 },
  { slug: "zahle", nameEn: "Zahle", nameAr: "زحلة", lat: 33.8497, lng: 35.9020 },
];

export const AMENITIES = [
  { slug: "wifi", nameEn: "Fast Wi-Fi", nameAr: "إنترنت سريع", icon: "wifi" },
  { slug: "coffee", nameEn: "Coffee and tea", nameAr: "قهوة وشاي", icon: "coffee" },
  { slug: "printer", nameEn: "Printer", nameAr: "طابعة", icon: "printer" },
  { slug: "parking", nameEn: "Parking", nameAr: "موقف سيارات", icon: "parking" },
  { slug: "ac", nameEn: "Air conditioning", nameAr: "تكييف", icon: "snowflake" },
  { slug: "generator", nameEn: "Backup power", nameAr: "كهرباء احتياطية", icon: "zap" },
  { slug: "kitchen", nameEn: "Kitchen", nameAr: "مطبخ", icon: "utensils" },
  { slug: "screen", nameEn: "Screen", nameAr: "شاشة", icon: "monitor" },
  { slug: "whiteboard", nameEn: "Whiteboard", nameAr: "سبورة", icon: "presentation" },
  { slug: "projector", nameEn: "Projector", nameAr: "جهاز عرض", icon: "projector" },
  { slug: "sound-system", nameEn: "Sound system", nameAr: "نظام صوت", icon: "speaker" },
  { slug: "soundproof", nameEn: "Soundproof", nameAr: "عازل للصوت", icon: "volume-x" },
  { slug: "coffee-service", nameEn: "Coffee service", nameAr: "خدمة قهوة", icon: "coffee" },
  { slug: "standing-desks", nameEn: "Standing desks", nameAr: "مكاتب للوقوف", icon: "arrow-up" },
];
