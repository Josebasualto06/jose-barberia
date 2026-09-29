import { redirect } from "next/navigation";

// El proxy redirige /app a /login si no hay sesión.
export default function HomePage() {
  redirect("/app");
}
