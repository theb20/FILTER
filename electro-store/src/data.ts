// Images : placeholders (remplacer par vos visuels produits détourés sur fond blanc)
const img = (label: string, w = 400, h = 400) =>
  `https://placehold.co/${w}x${h}/f4f6f9/1b1e27?text=${encodeURIComponent(label)}`;

export const categories = [
  { name: "Cell Phones", icon: "Smartphone", sub: true },
  { name: "Computers & Accessories", icon: "Laptop", sub: true },
  { name: "Television & Video", icon: "Tv", sub: true },
  { name: "Smartwatches", icon: "Watch", sub: true },
  { name: "Headphones", icon: "Headphones" },
  { name: "Camera & Photo", icon: "Camera" },
  { name: "Video Games", icon: "Gamepad2" },
  { name: "Sports & Outdoors", icon: "Bike" },
  { name: "Best Sellers", icon: "Tag", badge: "SALE 10%" },
  { name: "Top 100 Offers", icon: "BadgePercent" },
  { name: "New Arrivals", icon: "Sparkles" },
] as const;

export const brands = ["oppo", "DELL", "Lenovo", "ASUS", "SAMSUNG", "SONY"];

export const features = [
  { icon: "Package", title: "International Shipment", text: "Your orders are shipped seamlessly between countries" },
  { icon: "RotateCcw", title: "Extended 45 day returns", text: "You have the right to return your orders within 45 days." },
  { icon: "CreditCard", title: "Secure Payment", text: "Your payments are secure with our private security network." },
];

export type Product = {
  id: number; name: string; image: string; rating: number; reviews: number;
  price: number; oldPrice: number; badge?: { label: string; tone: "sale" | "top" };
  delivery: string; stockNote?: string; available?: number; sold?: number;
};

export const bestSellers: Product[] = [
  { id: 1, name: "Apple 10.9-inch iPad Air Wi-Fi Cellular 64GB", image: img("iPad Air"), rating: 5, reviews: 1, price: 629.99, oldPrice: 659.99, badge: { label: "17%", tone: "sale" }, delivery: "2-day Delivery" },
  { id: 2, name: "Apple iPhone 11 64GB Yellow Fully Unlocked", image: img("iPhone 11"), rating: 4, reviews: 1, price: 438.67, oldPrice: 479.67, badge: { label: "9%", tone: "sale" }, delivery: "2-day Delivery" },
  { id: 3, name: 'ASUS VivoBook 15 Thin and Light Laptop 15.6" FHD Display', image: img("Laptop"), rating: 4, reviews: 1, price: 469.0, oldPrice: 510.0, badge: { label: "TOP PRODUCT", tone: "top" }, delivery: "2-day Delivery", stockNote: "Only 5 left in stock" },
  { id: 4, name: "Cubitt Smart Watch CT2S Waterproof Fitness Tracker", image: img("Smart Watch"), rating: 3, reviews: 1, price: 65.0, oldPrice: 82.0, badge: { label: "21%", tone: "sale" }, delivery: "2-day Delivery" },
];

export const latestDeals: Product[] = [
  { id: 5, name: "Dragon Touch Max10 Tablet Android 10.0 OS", image: img("Tablet"), rating: 5, reviews: 1, price: 129.99, oldPrice: 189.99, badge: { label: "32%", tone: "sale" }, delivery: "", available: 11, sold: 41 },
  { id: 6, name: "Apple Watch Series 3 GPS – 42mm – Sport Band", image: img("Watch S3"), rating: 4, reviews: 1, price: 249.0, oldPrice: 299.0, badge: { label: "17%", tone: "sale" }, delivery: "", available: 21, sold: 48 },
];

export const dealOfWeek: Product = {
  id: 7, name: "Bose Noise Cancelling Wireless Bluetooth", image: img("Headphones"), rating: 4, reviews: 1,
  price: 439.0, oldPrice: 479.0, badge: { label: "8%", tone: "sale" }, delivery: "3-day Delivery",
};

export const images = {
  hero: img("Hero — femme au téléphone", 900, 460),
  speaker: img("Speaker", 300, 220),
  smartphones: img("Smartphones", 300, 220),
  phone11: img("iPhone 11", 300, 360),
  headphone: img("Momentum 3", 500, 240),
};
