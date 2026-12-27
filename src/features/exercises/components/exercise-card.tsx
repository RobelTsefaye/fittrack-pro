"use client";

import Link from "@/components/app-link";
import { ChevronRight, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exercisePath } from "@/lib/constants";
import { useI18n } from "@/lib/i18n-provider";
import { equipmentLabel } from "@/lib/muscle-group-label";

export interface ExerciseData {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  notes: string | null;
  isCustom: boolean;
}

interface ExerciseCardProps {
  exercise: ExerciseData;
  onEdit?: (exercise: ExerciseData) => void;
  onDelete?: (exercise: ExerciseData) => void;
}

export function ExerciseCard({ exercise, onEdit, onDelete }: ExerciseCardProps) {
  const { t } = useI18n();

  return (
    <li className="row !gap-1 !py-0 group">
      <Link href={exercisePath(exercise.id)} className="flex min-h-16 min-w-0 flex-1 flex-col justify-center rounded-2xl">
        <span className="truncate text-[1.0625rem] leading-tight font-semibold tracking-tight">{exercise.name}</span>
        <span className="mt-0.5 truncate text-sm text-ink2">
          {equipmentLabel(t, exercise.equipment)}
          {exercise.isCustom ? `, ${t("exercises.custom")}` : ""}
          {exercise.notes ? `, ${exercise.notes}` : ""}
        </span>
      </Link>

      {/* Custom exercises only. Always visible: a phone has no hover to reveal them. */}
      {exercise.isCustom && (
        <>
          <Button variant="ghost" size="icon" type="button" aria-label={t("exercises.editExercise")} onClick={() => onEdit?.(exercise)}>
            <Pencil className="!size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            type="button"
            className="hover:text-destructive"
            aria-label={t("exercises.deleteTitle")}
            onClick={() => onDelete?.(exercise)}
          >
            <Trash2 className="!size-4" />
          </Button>
        </>
      )}
      <ChevronRight className="h-5 w-5 shrink-0 text-ink3" />
    </li>
  );
}
