import type { Metadata } from "next";
import { IntakeForm } from "@/components/solicitud/IntakeForm";
import { getIntakeLink } from "@/lib/intake-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Cuéntanos de tu proyecto solar · Genera Solutions",
  robots: { index: false, follow: false },
};

export default async function SolicitudPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const link = await getIntakeLink(token);
  if (!link || !link.active) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f4efe4] px-6 text-center">
        <p className="text-lg font-semibold text-[#12241c]">
          Este enlace ya no está disponible.
        </p>
        <p className="max-w-md text-sm text-[#4d5c55]">
          Escríbenos a Genera Solutions y te enviamos uno nuevo.
        </p>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-[#f4efe4] text-[#12241c]">
      <IntakeForm
        token={link.id}
        mode={link.mode}
        label={link.label}
        prefillName={link.clientName}
      />
    </div>
  );
}
