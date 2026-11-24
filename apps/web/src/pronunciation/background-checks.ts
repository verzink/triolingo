import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { modelInstalled, pendingChecks, savePronunciation } from "../api/pronunciation";
import { analysisQuery, healthQuery } from "../api/queries";
import { Conversation } from "../conversation/context";
import { conversationStatus } from "../conversation/machine";
import { checkPronunciation } from "./check";
import { createPronunciationRunner } from "./runner";

const lockName = "triolingo-pronunciation";

export function useBackgroundChecks(busy: boolean): void {
  const queryClient = useQueryClient();
  const [runner] = useState(() =>
    createPronunciationRunner({
      modelInstalled,
      pendingChecks,
      check: checkPronunciation,
      save: savePronunciation,
      saved: () => {
        void queryClient.invalidateQueries({ queryKey: ["sessions"] });
      },
      exclusively: (work) => navigator.locks.request(lockName, work),
    }),
  );
  const savedSessionId = Conversation.useSelector((snapshot) =>
    conversationStatus(snapshot) === "ended" && snapshot.context.result?.kept === true
      ? snapshot.context.session?.id
      : undefined,
  );
  const { data: analysis } = useQuery({
    ...analysisQuery(savedSessionId ?? ""),
    enabled: savedSessionId !== undefined,
  });
  const analysisStatus = analysis?.status;
  const { data: health } = useQuery(healthQuery);
  const modelReady = health?.pronunciationModel === true;

  useEffect(() => {
    if (busy) {
      runner.stop();
    } else {
      void runner.wake();
    }
  }, [busy, runner]);

  useEffect(() => {
    if (analysisStatus !== undefined) {
      void runner.wake();
    }
  }, [analysisStatus, runner]);

  useEffect(() => {
    if (modelReady && !busy) {
      void runner.wake();
    }
  }, [modelReady, busy, runner]);
}
