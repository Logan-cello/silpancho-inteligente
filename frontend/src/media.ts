import heroElValle from "./assets/images/hero-el-valle.jpg";
import prod01 from "./assets/images/prod-01.jpg";
import prod02 from "./assets/images/prod-02.jpg";
import prod03 from "./assets/images/prod-03.jpg";
import prod04 from "./assets/images/prod-04.jpg";
import prod05 from "./assets/images/prod-05.svg";

export const HERO_IMAGE = heroElValle;

export const PRODUCT_IMAGES: Record<string, string> = {
  "PROD-01": prod01,
  "PROD-02": prod02,
  "PROD-03": prod03,
  "PROD-04": prod04,
  "PROD-05": prod05,
};

export function productImage(productId: string): string {
  return PRODUCT_IMAGES[productId] ?? heroElValle;
}
