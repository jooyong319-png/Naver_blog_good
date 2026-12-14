import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "딸기씨의 답방 노트",
  description: "이웃의 이야기에, 나다운 한마디.",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
