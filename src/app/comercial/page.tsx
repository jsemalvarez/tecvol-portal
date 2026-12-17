import type { Metadata } from "next";
import { PaginaComercial } from "@/components/comercial/PaginaComercial";

export const metadata: Metadata = {
  title: "Sus transformadores · Tecvol",
  robots: { index: false, follow: false },
};

export default function PaginaDelComercial() {
  return <PaginaComercial />;
}
