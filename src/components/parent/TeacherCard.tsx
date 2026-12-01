import { BadgeCheck, ShieldCheck, UserRound } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/primitives";

/** Teacher profile card shown to parents: photo, qualification, experience, verified badge. No phone. */
export async function TeacherCard(props: {
  teacherId: string;
  name: string | null;
  qualification: string | null;
  experienceYears: number | null;
  ratingAvg: number | null;
  ratingCount: number;
  hasPhoto: boolean;
  policeVerified?: boolean;
}) {
  const t = await getTranslations("parent.teacherCard");
  return (
    <div className="flex gap-3">
      {props.hasPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, auth-checked image route
        <img src={`/api/teacher-photo/${props.teacherId}`} alt="" width={64} height={64} className="size-16 shrink-0 rounded-2xl object-cover ring-1 ring-line" />
      ) : (
        <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <UserRound className="size-8" aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-1.5 font-bold">
          {props.name}
          <Badge tone="success">
            <BadgeCheck className="mr-0.5 size-3.5" aria-hidden="true" />
            {t("verified")}
          </Badge>
          {props.policeVerified && (
            <Badge tone="brand">
              <ShieldCheck className="mr-0.5 size-3.5" aria-hidden="true" />
              {t("police")}
            </Badge>
          )}
        </p>
        {props.qualification && <p className="text-sm text-muted">{props.qualification}</p>}
        <p className="text-sm">
          {t("experience", { years: props.experienceYears ?? 0 })} ·{" "}
          {props.ratingCount > 0 ? t("rating", { avg: Number(props.ratingAvg ?? 0).toFixed(1), count: props.ratingCount }) : t("newTeacher")}
        </p>
      </div>
    </div>
  );
}
