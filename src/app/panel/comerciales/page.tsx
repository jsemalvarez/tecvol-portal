import type { Metadata } from "next";
import { PanelComerciales } from "@/components/panel/Comerciales";

export const metadata: Metadata = {
  title: "Comerciales · Panel · Tecvol",
  robots: { index: false, follow: false },
};

export default function PaginaComerciales() {
  return <PanelComerciales />;
}
