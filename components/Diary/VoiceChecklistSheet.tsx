/**
 * The voice checklist: listens, shows what was heard as species rows, lets the
 * user fix them, and adds them to the diary (VOICE_INPUT_PLAN.md, variant B,
 * phase 3; Notion #291).
 *
 * Rendered inside the global bottom sheet, so it loads its own data rather
 * than taking it as props: the sheet's content is a snapshot of the moment it
 * was opened, and both lists may still be loading then.
 *
 * The first time it opens it explains itself before listening: the
 * microphone here is dictation of species names, not identification by
 * birdsong (a feature planned later), and the explanation also comes right
 * before the system's microphone prompt.
 *
 * Rows of finished listening rounds are the editable state; what is being
 * heard right now is shown below them as a dimmed preview of species (the
 * recognizer's text only for a choice to make) and joins them when the round
 * ends ("Stop", or the recognizer's own end of session). A second round ("Say
 * more") adds to the same rows.
 */
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { BottomSheetScrollView, BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { EdgeInsets, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { useTheme, ThemeColors } from "../../store/theme-context";
import { useFilters } from "../../store/filters-context";
import { useLanguage } from "../../store/language-context";
import { useDropdownQuery } from "../../hooks/useDropdownQuery";
import { joinTranscript, recognitionLocale, useSpeechInput } from "../../hooks/useSpeechInput";
import {
  isSpeechLanguageModelSupported,
  PreparedLanguageModel,
  prepareSpeechLanguageModel,
} from "../../services/speechLanguageModel";
import {
  useCreateObservations,
  useUpdateObservations,
} from "../../hooks/Observation/useOfflineObservation";
import * as observationRepository from "../../hooks/repositories/observationRepository";
import { fetchDiarySpeciesObservations, fetchSpecies } from "../../util/fetches";
import { hasSeenVoiceIntro, markVoiceIntroSeen } from "../../util/storageHelper";
import { createVoiceMatcher } from "../../util/speciesVoiceMatch";
import {
  buildSavePlan,
  chooseReading,
  chooseSpecies,
  existingBySpecies,
  mergeRows,
  numberPreview,
  parseQuantityInput,
  recognitionHints,
  recognitionNames,
  removeRow,
  rowOutcome,
  rowsFromEntries,
  setRowQuantity,
  VoiceRow,
} from "../../util/voiceChecklist";
import { SpeciesDropdownItem } from "../../types";

interface VoiceChecklistSheetProps {
  diaryId: number;
  territory: number | null;
  // New observations take the diary's location privacy, as in the editor.
  defaultLocationPrivate: boolean;
  dismiss: () => void;
}

export const diarySpeciesObservationsKey = (diaryId: number) =>
  // Under "DiarySpecies" on purpose: never persisted (services/queryPersist.ts)
  // and invalidated together with the species ids after any edit.
  ["DiarySpecies", diaryId, "observations"] as const;

// How long the first listening waits for the custom language model to
// compile (see languageModel below). A guess for the check on the phone.
const MODEL_WAIT_MS = 8000;

const VoiceChecklistSheet = ({
  diaryId,
  territory,
  defaultLocationPrivate,
  dismiss,
}: VoiceChecklistSheetProps) => {
  const { t, i18n } = useTranslation();
  const { Colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => stylesFn(Colors, insets), [Colors, insets]);
  const queryClient = useQueryClient();
  const { date } = useFilters();
  const { language } = useLanguage();
  const speech = useSpeechInput();

  // The same query as the editor's species picker (ObservationForm): one cache,
  // so a list opened there once is here offline too.
  const { query: speciesQuery } = useDropdownQuery<SpeciesDropdownItem>({
    type: "SpeciesDropdown",
    queryFn: (sort) => fetchSpecies(territory, sort, date),
    params: [territory, language, date],
    enabled: !!territory && date !== undefined,
  });
  const species = speciesQuery.data;

  const existingQuery = useQuery({
    queryKey: diarySpeciesObservationsKey(diaryId),
    queryFn: () => fetchDiarySpeciesObservations(diaryId),
    staleTime: 0,
  });

  const matcher = useMemo(
    () =>
      createVoiceMatcher(
        species ?? [],
        (s) => [s.label, s.name, s.name_en, s.name_ru, s.name_lang],
        (s) => s.value,
      ),
    [species],
  );

  // null while the flag is being read: neither the intro nor listening yet.
  const [introSeen, setIntroSeen] = useState<boolean | null>(null);
  useEffect(() => {
    void hasSeenVoiceIntro().then(setIntroSeen);
  }, []);

  const handleIntroDone = useCallback(() => {
    void markVoiceIntroSeen();
    setIntroSeen(true);
  }, []);

  const [rows, setRows] = useState<VoiceRow[]>([]);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Read on every render, like the editor's pending species: a local write is
  // not a react-query change, and the list must see an offline add at once.
  const { pendingCreates, patchesById, deletedIds } = observationRepository.getOverlay();
  const existing = existingBySpecies(
    existingQuery.data ?? [],
    [...pendingCreates, ...patchesById.values()],
    deletedIds,
    diaryId,
  );

  // What to match: each final result in its best reading (chooseReading),
  // then the partial one. Chosen once per final result — every partial
  // result re-renders, and trying each reading again would make the preview
  // lag on a long dictation.
  const readings = useMemo(() => new Map<string, string>(), [matcher]);
  const transcript = useMemo(() => {
    const chosen = speech.finals.map((final, i) => {
      const drafts = speech.drafts[i] ?? [];
      const key = [final, ...drafts].join("\n");
      let reading = readings.get(key);
      if (reading === undefined) {
        reading = chooseReading(matcher, final, drafts);
        readings.set(key, reading);
      }
      return reading;
    });
    return joinTranscript(chosen, speech.partial);
  }, [matcher, readings, speech.finals, speech.drafts, speech.partial]);

  const preview = useMemo(
    () => (transcript ? rowsFromEntries(matcher(transcript)) : []),
    [matcher, transcript],
  );

  // A round has ended: what it heard joins the rows.
  const wasListening = useRef(false);
  useEffect(() => {
    if (speech.isListening) {
      wasListening.current = true;
      return;
    }
    if (!wasListening.current) return;
    wasListening.current = false;
    if (transcript) {
      setRows((prev) => mergeRows(prev, rowsFromEntries(matcher(transcript))));
    }
    speech.reset();
    // Curated: runs when listening stops; transcript and matcher are read as
    // they are at that moment.
  }, [speech.isListening]);

  // The territory's names in the language the recognizer listens in (the UI
  // language, see recognitionLocale), handed to it at every start.
  const hints = useMemo(
    () => recognitionHints(species ?? [], i18n.language),
    [species, i18n.language],
  );

  // iOS 17+: a model trained on those names, compiled on the phone (seconds
  // the first time, then from disk). undefined while it is being prepared,
  // null where there is none — dictation then relies on the hints alone.
  const [languageModel, setLanguageModel] = useState<PreparedLanguageModel | null | undefined>(
    () => (isSpeechLanguageModelSupported() ? undefined : null),
  );
  useEffect(() => {
    if (!species?.length) return;
    // Asked even where there can be no model: the service logs why (dev
    // diagnostics for the check on the phone), and answers null at once.
    const supported = isSpeechLanguageModelSupported();
    let active = true;
    if (supported) setLanguageModel(undefined);
    const names = recognitionNames(species, i18n.language);
    // The first compile must not keep the user waiting to speak: past the
    // limit listening starts without the model, and it joins at the next
    // "say more" once ready.
    const timer = supported
      ? setTimeout(() => active && setLanguageModel((m) => m ?? null), MODEL_WAIT_MS)
      : undefined;
    void prepareSpeechLanguageModel(recognitionLocale(i18n.language), names).then((model) => {
      clearTimeout(timer);
      if (active) setLanguageModel(model);
    });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [species, i18n.language]);

  // Listening starts on its own once there is a list to match against, the
  // intro is behind and the model is settled: the tap that opened the sheet
  // was the tap on the microphone.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || !species?.length || !introSeen) return;
    if (languageModel === undefined) return;
    autoStarted.current = true;
    void speech.start({ contextualStrings: hints, customLanguageModel: languageModel });
  }, [species, introSeen, languageModel]);

  const createMutation = useCreateObservations();
  const updateMutation = useUpdateObservations();

  const plan = buildSavePlan(rows, existing, diaryId, defaultLocationPrivate);
  const saveCount = plan.creates.length + plan.adds.length;
  const existingReady = existingQuery.isSuccess;

  const handleSave = useCallback(async () => {
    if (saving || saveCount === 0) return;
    setSaving(true);
    try {
      if (plan.creates.length) {
        await createMutation.mutateAsync({ items: plan.creates });
        const created = new Set(plan.creates.map((c) => c.speciesData.value));
        // Out of the sheet as soon as they are written, so a retry after a
        // failure below cannot add them twice.
        setRows((prev) => prev.filter((r) => !r.species || !created.has(r.species.value)));
      }
      // One by one, each row leaving the sheet once written: a failure stops
      // here with an error toast, and what is left is exactly what did not
      // go through.
      for (const add of plan.adds) {
        await updateMutation.mutateAsync({ items: [add] });
        setRows((prev) => prev.filter((r) => r.species?.value !== add.speciesData.value));
      }
      queryClient.invalidateQueries({ queryKey: ["DiarySpecies", diaryId] });
      dismiss();
    } catch {
      // Already shown by useMutationWithTranslation; the sheet stays open with
      // the rows that were not saved.
      queryClient.invalidateQueries({ queryKey: ["DiarySpecies", diaryId] });
    } finally {
      setSaving(false);
    }
  }, [saving, saveCount, plan, createMutation, updateMutation, queryClient, diaryId, dismiss]);

  const handleSayMore = useCallback(() => {
    setEditingKey(null);
    void speech.start({ contextualStrings: hints, customLanguageModel: languageModel });
  }, [speech.start, hints, languageModel]);

  const renderQuantity = (row: VoiceRow, shown: number | null, prefix = "") => {
    if (editingKey === row.key) {
      return (
        <BottomSheetTextInput
          style={styles.quantityInput}
          defaultValue={row.quantity?.toString() ?? ""}
          keyboardType="number-pad"
          autoFocus
          selectTextOnFocus
          placeholder={t("quantity_placeholder")}
          placeholderTextColor={Colors.textSecondary}
          onEndEditing={(e) => {
            const { valid, quantity } = parseQuantityInput(e.nativeEvent.text);
            if (valid) setRows((prev) => setRowQuantity(prev, row.key, quantity));
            setEditingKey(null);
          }}
          testID={`voice-row-quantity-input-${row.key}`}
        />
      );
    }
    return (
      <Pressable
        style={styles.quantityChip}
        onPress={() => setEditingKey(row.key)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={t("voice_edit_quantity")}
        testID={`voice-row-quantity-${row.key}`}
      >
        <Text style={styles.quantityText}>{shown === null ? "×?" : `${prefix}${shown}`}</Text>
        <Ionicons name="pencil" size={12} color={Colors.textSecondary} />
      </Pressable>
    );
  };

  const renderRow = (row: VoiceRow, index: number) => {
    const outcome = rowOutcome(row, existing);
    let icon: "checkmark" | "help" | "ellipse-outline" = "checkmark";
    let main: string;
    let detail: string | null = null;
    let quantity: ReactNode = null;
    let dimmed = false;

    if (outcome.kind === "create") {
      main = outcome.species.label;
      quantity = renderQuantity(row, row.quantity, "×");
    } else if (outcome.kind === "add") {
      main = outcome.species.label;
      detail =
        outcome.from === null
          ? t("voice_exists_will_be", { to: outcome.to })
          : t("voice_exists_change", { from: outcome.from, to: outcome.to });
      quantity = renderQuantity(row, row.quantity, "+");
    } else if (outcome.kind === "exists") {
      icon = "ellipse-outline";
      main = outcome.species.label;
      detail = t("voice_exists");
      dimmed = true;
    } else {
      // A choice to make: the candidates are the chips below, and the words
      // heard say why they were offered (user's request, 2026-12-24) — the
      // only place the recognizer's text is shown (see rowsFromEntries).
      icon = "help";
      main = t("voice_choose_species");
      detail = t("voice_heard_as", { heard: row.heard });
      quantity = renderQuantity(row, row.quantity, "×");
    }

    return (
      <View key={row.key} style={styles.row} testID={`voice-row-${outcome.kind}`}>
        <View style={styles.rowLine}>
          <Text style={styles.rowNumber}>{index + 1}.</Text>
          <Ionicons
            name={icon}
            size={18}
            color={icon === "checkmark" ? Colors.green : Colors.textSecondary}
          />
          <View style={styles.rowText}>
            <Text style={[styles.rowMain, dimmed && styles.dimmed]} numberOfLines={2}>
              {main}
            </Text>
            {detail && <Text style={styles.rowDetail}>{detail}</Text>}
          </View>
          {quantity}
          <Pressable
            onPress={() => setRows((prev) => removeRow(prev, row.key))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("voice_remove_row")}
            testID={`voice-row-remove-${row.key}`}
          >
            <Ionicons name="close-circle-outline" size={22} color={Colors.textSecondary} />
          </Pressable>
        </View>
        {!row.species && row.candidates.length > 0 && (
          <View style={styles.candidates}>
            {row.candidates.map((candidate) => (
              <Pressable
                key={candidate.value}
                style={styles.candidate}
                onPress={() => setRows((prev) => chooseSpecies(prev, row.key, candidate))}
                testID={`voice-row-candidate-${candidate.value}`}
              >
                <Text style={styles.candidateText}>{candidate.label}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    );
  };

  const renderPreviewRow = (row: VoiceRow, index: number) => (
    <View key={row.key} style={[styles.row, styles.previewRow, styles.rowLine]}>
      <Text style={styles.rowNumber}>{previewNumbers.numbers[index]}.</Text>
      <Text style={[styles.rowMain, styles.rowText]} numberOfLines={1}>
        {row.species?.label ??
          t("voice_preview_choice", {
            heard: row.heard,
            candidates: row.candidates.map((c) => c.label).join(" / "),
          })}
        {row.quantity !== null ? `  ×${row.quantity}` : ""}
      </Text>
    </View>
  );

  // While listening the preview counts too: the total is what the list will
  // hold once the round ends.
  const previewNumbers = numberPreview(rows, speech.isListening ? preview : []);

  const listMissing = !speciesQuery.isLoading && !species?.length;
  // Volume is -2..10, below 0 is silence: grow the dot with the voice.
  const level = Math.max(0, Math.min(1, speech.volume / 10));

  return (
    <BottomSheetScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      testID="voice-checklist-sheet"
    >
      <Text style={styles.title}>{t("voice_checklist_title")}</Text>

      {speciesQuery.isLoading ? (
        <View style={styles.message}>
          <ActivityIndicator color={Colors.main100} />
          <Text style={styles.messageText}>{t("voice_loading_species")}</Text>
        </View>
      ) : introSeen === null ? null : !introSeen ? (
        <View style={styles.intro} testID="voice-intro">
          <Ionicons name="mic" size={32} color={Colors.main100} />
          <Text style={styles.introText}>{t("voice_intro_text")}</Text>
          <Pressable
            style={[styles.primaryButton, styles.introButton]}
            onPress={handleIntroDone}
            testID="voice-intro-start-button"
          >
            <Text style={styles.primaryText}>{t("voice_intro_start")}</Text>
          </Pressable>
        </View>
      ) : listMissing ? (
        <View style={styles.message} testID="voice-species-list-missing">
          <Text style={styles.messageText}>{t("voice_species_list_missing")}</Text>
        </View>
      ) : (
        <>
          <View style={styles.actions}>
            {speech.isListening ? (
              <Pressable
                style={styles.primaryButton}
                onPress={speech.stop}
                disabled={speech.status === "stopping"}
                testID="voice-stop-button"
              >
                <View
                  style={[
                    styles.levelDot,
                    { transform: [{ scale: 0.6 + level * 0.8 }] },
                  ]}
                />
                <Text style={styles.primaryText}>{t("voice_stop")}</Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  style={[
                    styles.primaryButton,
                    (saveCount === 0 || saving || !existingReady) && styles.disabled,
                  ]}
                  onPress={handleSave}
                  disabled={saveCount === 0 || saving || !existingReady}
                  testID="voice-save-button"
                >
                  {saving ? (
                    <ActivityIndicator color={Colors.textOpposite} />
                  ) : (
                    <Text style={styles.primaryText}>
                      {t("voice_add_count", { count: saveCount })}
                    </Text>
                  )}
                </Pressable>
                <Pressable
                  style={styles.secondaryButton}
                  onPress={handleSayMore}
                  disabled={saving}
                  accessibilityRole="button"
                  testID="voice-say-more-button"
                >
                  <Ionicons name="mic-outline" size={20} color={Colors.main100} />
                  <Text style={styles.secondaryText}>{t("voice_say_more")}</Text>
                </Pressable>
              </>
            )}
          </View>

          {existingQuery.isError && !existingQuery.data && (
            <Text style={styles.warning} testID="voice-existing-unavailable">
              {t("voice_existing_unavailable")}
            </Text>
          )}

          {/* Only the hint, not the live transcript: what was heard shows as
              the species of the preview rows below. */}
          {speech.isListening && <Text style={styles.hint}>{t("voice_listening_hint")}</Text>}

          {previewNumbers.total > 0 && (
            <Text style={styles.total} testID="voice-species-total">
              {t("voice_species_total", { count: previewNumbers.total })}
            </Text>
          )}

          {rows.map(renderRow)}
          {speech.isListening && preview.map(renderPreviewRow)}

          {!speech.isListening && rows.length === 0 && (
            <Text style={styles.hint}>{t("voice_listening_hint")}</Text>
          )}
        </>
      )}
    </BottomSheetScrollView>
  );
};

export default VoiceChecklistSheet;

const stylesFn = (Colors: ThemeColors, insets: EdgeInsets) =>
  StyleSheet.create({
    container: {
      paddingHorizontal: 16,
      // Clears the system bar, see UniversalBottomSheet.
      paddingBottom: Math.max(32, insets.bottom),
      gap: 8,
    },
    title: {
      fontSize: 17,
      fontWeight: "600",
      color: Colors.textMain,
      textAlign: "center",
      marginBottom: 4,
    },
    message: {
      alignItems: "center",
      gap: 8,
      paddingVertical: 24,
    },
    messageText: {
      fontSize: 14,
      color: Colors.textSecondary,
      textAlign: "center",
    },
    intro: {
      alignItems: "center",
      gap: 12,
      paddingVertical: 8,
    },
    introText: {
      fontSize: 15,
      lineHeight: 21,
      color: Colors.textMain,
      textAlign: "center",
    },
    introButton: {
      flex: 0,
      alignSelf: "stretch",
    },
    actions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginBottom: 4,
    },
    // Large on purpose: pressed in gloves.
    primaryButton: {
      flex: 1,
      flexDirection: "row",
      gap: 10,
      height: 52,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: Colors.main100,
      borderRadius: 8,
    },
    primaryText: {
      fontWeight: "600",
      fontSize: 16,
      color: Colors.textOpposite,
    },
    secondaryButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      height: 52,
      paddingHorizontal: 12,
    },
    secondaryText: {
      fontSize: 15,
      fontWeight: "500",
      color: Colors.main100,
    },
    disabled: {
      opacity: 0.5,
    },
    levelDot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: Colors.error500,
    },
    hint: {
      fontSize: 14,
      color: Colors.textSecondary,
      fontStyle: "italic",
      paddingVertical: 4,
    },
    warning: {
      fontSize: 13,
      color: Colors.error600,
    },
    row: {
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: Colors.border,
    },
    previewRow: {
      opacity: 0.5,
    },
    rowLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    rowText: {
      flex: 1,
    },
    // Fixed width, so that names line up past 9.
    rowNumber: {
      minWidth: 24,
      fontSize: 14,
      color: Colors.textSecondary,
      fontVariant: ["tabular-nums"],
    },
    total: {
      fontSize: 14,
      fontWeight: "600",
      color: Colors.textMain,
    },
    rowMain: {
      fontSize: 15,
      color: Colors.textMain,
    },
    rowDetail: {
      fontSize: 12,
      color: Colors.textSecondary,
      marginTop: 2,
    },
    dimmed: {
      color: Colors.textSecondary,
    },
    quantityChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 14,
      backgroundColor: Colors.primary200,
    },
    quantityText: {
      fontSize: 14,
      fontWeight: "600",
      color: Colors.textMain,
    },
    quantityInput: {
      minWidth: 64,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: Colors.main100,
      fontSize: 15,
      color: Colors.textMain,
      textAlign: "center",
    },
    candidates: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 8,
      marginLeft: 28,
    },
    candidate: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: Colors.primary300,
      backgroundColor: Colors.primary100,
    },
    candidateText: {
      fontSize: 14,
      color: Colors.textMain,
    },
  });
