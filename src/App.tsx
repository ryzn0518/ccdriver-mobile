import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Alert,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { fetch as nativeFetch } from "expo/fetch";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as Network from "expo-network";
import * as Clipboard from "expo-clipboard";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { HerdrController } from "./herdr/controller.ts";
import type { HerdrAgent, HerdrKey } from "./herdr/contracts.ts";
import {
  WorkspacePreferences,
  terminalPreferenceKey,
} from "./herdr/preferences.ts";
import {
  StatusBoard,
  statusTitles,
  type StatusCounts,
  type StatusFilter,
} from "./ui/StatusBoard.tsx";
import { AgentCard } from "./ui/AgentCard.tsx";
import { SessionSwitcher } from "./ui/SessionSwitcher.tsx";
import {
  agentForApp,
  boardSections,
  machineOf,
  machinesOf,
  titleOf,
} from "./herdr/presentation.ts";
import { AnswerDock } from "./ui/AnswerDock.tsx";
import { TerminalControls } from "./ui/TerminalControls.tsx";
import { TerminalOutput } from "./ui/TerminalOutput.tsx";
import { statusLabels } from "./ui/theme.ts";
import { AppThemeProvider, themedStyles } from "./ui/AppTheme.tsx";
import { AppearanceSettings } from "./ui/AppearanceSettings.tsx";
import { SessionAppearanceSheet } from "./ui/SessionAppearanceSheet.tsx";

function makeController() {
  return new HerdrController({
    fetch: nativeFetch,
    newID: () => Crypto.randomUUID(),
    secrets: {
      read: (key) => SecureStore.getItemAsync(key),
      write: (key, value) =>
        SecureStore.setItemAsync(key, value, {
          keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        }),
      remove: (key) => SecureStore.deleteItemAsync(key),
    },
    data: {
      read: (key) => AsyncStorage.getItem(key),
      write: (key, value) => AsyncStorage.setItem(key, value),
      remove: (key) => AsyncStorage.removeItem(key),
    },
  });
}

function Button({
  label,
  onPress,
  disabled = false,
  primary = false,
}: {
  label: string;
  onPress(): void;
  disabled?: boolean;
  primary?: boolean;
}) {
  const { styles } = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary && styles.primaryButton,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.buttonText, primary && styles.primaryText]}>
        {label}
      </Text>
    </Pressable>
  );
}

function Field({ label, ...props }: TextInputProps & { label: string }) {
  const { colors, scheme, styles } = useStyles();
  return (
    <View style={styles.field}>
      <Text style={styles.secondary}>{label}</Text>
      <TextInput
        {...props}
        keyboardAppearance={scheme}
        selectionColor={colors.accent}
        accessibilityLabel={label}
        autoCorrect={false}
        autoCapitalize="none"
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
    </View>
  );
}

function Client({ preferences }: { preferences: WorkspacePreferences }) {
  const { colors, scheme, styles } = useStyles();
  const [controller] = useState(makeController);
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
  );
  const [origin, setOrigin] = useState("");
  const [token, setToken] = useState("");
  const prefs = useSyncExternalStore(
    preferences.subscribe,
    preferences.getSnapshot,
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [switcher, setSwitcher] = useState(false);
  const [manualTerminal, setManualTerminal] = useState<string | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [machine, setMachine] = useState("全部");
  const [tab, setTab] = useState<"agents" | "machines">("agents");
  const [fontSize, setFontSize] = useState(13);
  const [settings, setSettings] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const connection = state.connection?.origin;
  const selectedID = state.selected?.terminal_id;
  const preferenceKey =
    selectedID && connection
      ? terminalPreferenceKey(connection, selectedID)
      : null;
  const draft = preferenceKey ? (prefs.drafts[preferenceKey] ?? "") : "";
  const appearanceOf = (agent: HerdrAgent) =>
    connection
      ? prefs.appearances[terminalPreferenceKey(connection, agent.terminal_id)]
      : undefined;
  const pinned = useMemo(
    () =>
      new Set(
        (state.snapshot?.agents ?? [])
          .filter(
            (agent) =>
              connection &&
              prefs.pinned.includes(
                terminalPreferenceKey(connection, agent.terminal_id),
              ),
          )
          .map((agent) => agent.terminal_id),
      ),
    [state.snapshot, connection, prefs.pinned],
  );
  const machines = machinesOf(state.snapshot);
  const allSections = useMemo(
    () => boardSections(state.snapshot?.agents ?? [], machine, query, pinned),
    [state.snapshot, machine, query, pinned],
  );
  const counts: StatusCounts = {
    blocked: 0,
    working: 0,
    done: 0,
    idle: 0,
    unknown: 0,
  };
  for (const section of allSections)
    counts[section.status] = section.data.length;
  const sections =
    statusFilter === "all"
      ? allSections
      : allSections.filter((section) => section.status === statusFilter);
  const orderedAgents = useMemo(
    () =>
      boardSections(state.snapshot?.agents ?? [], "全部", "", pinned).flatMap(
        (section) => section.data,
      ),
    [state.snapshot, pinned],
  );
  const selectedIndex = orderedAgents.findIndex(
    (agent) => agent.terminal_id === selectedID,
  );
  const openAgent = (agent: HerdrAgent) => {
    Keyboard.dismiss();
    setCopied(false);
    controller.select(agent);
    setSwitcher(false);
    setPaletteOpen(false);
  };
  const togglePin = (agent: HerdrAgent) => {
    if (connection)
      preferences.togglePin(
        terminalPreferenceKey(connection, agent.terminal_id),
      );
  };

  // Restore the existing app's saved connection from the same Keychain key.
  useEffect(() => {
    void controller.load();
  }, [controller, preferences]);

  // Keep terminal controls visible when the software keyboard reduces the viewport.
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setKeyboardOpen(true),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardOpen(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Poll only while foregrounded; abort reads on navigation or network changes.
  useEffect(() => {
    if (!connection) return;
    let disposed = false;
    let request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let generation = 0;
    const pause = () => {
      ++generation;
      request?.abort();
      clearTimeout(timer);
    };
    const tick = async (current: number) => {
      if (
        disposed ||
        current !== generation ||
        AppState.currentState !== "active"
      )
        return;
      request = new AbortController();
      await controller.sync(request.signal);
      if (
        !disposed &&
        current === generation &&
        AppState.currentState === "active"
      ) {
        timer = setTimeout(
          () => void tick(current),
          controller.getSnapshot().phase === "offline"
            ? 10_000
            : selectedID
              ? 2_000
              : 5_000,
        );
      }
    };
    const wake = () => {
      pause();
      void tick(generation);
    };
    const appState = AppState.addEventListener("change", (value) =>
      value === "active" ? wake() : pause(),
    );
    const network = Network.addNetworkStateListener(wake);
    wake();
    return () => {
      disposed = true;
      pause();
      appState.remove();
      network.remove();
    };
  }, [connection, selectedID, controller]);

  const refresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    void controller
      .sync(new AbortController().signal)
      .finally(() => setRefreshing(false));
  };
  const send = async () => {
    if (!preferenceKey) return;
    Keyboard.dismiss();
    const submitted = useTerminalInput
      ? await controller.input(draft, new AbortController().signal)
      : await controller.send(draft, new AbortController().signal);
    if (submitted) {
      preferences.setDraft(preferenceKey, "");
      refresh();
    }
  };
  const selected = state.selected;
  const supportsInput = Boolean(
    state.snapshot?.capabilities?.includes("terminal-input-v1"),
  );
  const useTerminalInput = Boolean(
    selected &&
    (manualTerminal === selectedID ||
      !selected.agent ||
      ["blocked", "unknown"].includes(selected.agent_status)),
  );
  const controlsReady =
    state.phase === "ready" &&
    !state.pending &&
    !state.busy &&
    state.inputReady &&
    supportsInput;
  const readyToSend =
    prefs.ready &&
    selected &&
    (useTerminalInput
      ? controlsReady
      : selected.agent &&
        ["idle", "done"].includes(selected.agent_status) &&
        state.phase === "ready" &&
        !state.pending &&
        !state.busy);
  const [keyboardDialog, setKeyboardDialog] = useState<string | null>(null);
  const [answered, setAnswered] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const touchDialog =
    state.dialog && state.snapshot?.capabilities?.includes("touch-dialog-v1")
      ? state.dialog
      : null;
  const showDialogKeyboard = Boolean(
    touchDialog && keyboardDialog === touchDialog.id,
  );
  const chooseAnswer = async (optionID: string) => {
    const dialog = touchDialog;
    if (!dialog || answered?.id === dialog.id) return;
    Keyboard.dismiss();
    const sent = await controller.answer(
      dialog.id,
      optionID,
      new AbortController().signal,
    );
    if (sent)
      setAnswered({
        id: dialog.id,
        label: dialog.options.find((o) => o.id === optionID)?.label ?? "",
      });
    refresh();
  };
  const pressKey = (key: HerdrKey) => {
    Keyboard.dismiss();
    void controller.keys([key], new AbortController().signal).then(refresh);
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StatusBar
        barStyle={scheme === "dark" ? "light-content" : "dark-content"}
      />
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          {selected ? (
            <Button
              label="‹ 会话"
              disabled={state.busy}
              onPress={() => {
                controller.select(null);
                setCopied(false);
              }}
            />
          ) : (
            <Text style={styles.brand}>ccdriver-mobile</Text>
          )}
          <Button
            label={settings ? "返回" : "设置"}
            onPress={() => setSettings(!settings)}
            disabled={state.busy}
          />
        </View>
        <View style={styles.connectionLine}>
          <View
            style={[
              styles.dot,
              {
                backgroundColor:
                  state.phase === "ready" ? colors.done : colors.blocked,
              },
            ]}
          />
          <Text style={styles.meta}>
            {state.phase === "loading"
              ? "正在读取连接"
              : connection
                ? state.phase === "offline"
                  ? "离线 · 保留上次输出"
                  : "NetBird · 已连接"
                : "连接你的 Herdr"}
          </Text>
          {connection ? (
            <Pressable
              accessibilityRole="button"
              onPress={refresh}
              disabled={state.busy}
              style={styles.refresh}
            >
              <Text style={styles.secondary}>刷新</Text>
            </Pressable>
          ) : null}
        </View>
        {state.error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {state.error}
          </Text>
        ) : null}

        {prefs.error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {prefs.error}
          </Text>
        ) : null}
        {!connection || settings ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.form}
          >
            <AppearanceSettings
              value={prefs.theme}
              disabled={!prefs.ready}
              onChange={(mode) => preferences.setTheme(mode)}
            />
            <Text style={styles.heading}>
              {connection ? "连接" : "你的 Herdr，随身带着。"}
            </Text>
            <Text style={styles.secondary}>
              沿用当前 NetBird 连接，填写原来的服务器地址和访问令牌。
            </Text>
            {connection ? (
              <>
                <Text selectable style={styles.address}>
                  {connection}
                </Text>
                <Text style={styles.secondary}>
                  已保存访问令牌，打开 App 会自动连接。
                </Text>
                <Button
                  label="移除连接"
                  disabled={state.busy}
                  onPress={() =>
                    Alert.alert(
                      "移除连接？",
                      "只移除本机保存的信息，不会关闭 Herdr 中的会话。",
                      [
                        { text: "取消", style: "cancel" },
                        {
                          text: "移除",
                          style: "destructive",
                          onPress: () => {
                            void controller.disconnect();
                            setSettings(false);
                          },
                        },
                      ],
                    )
                  }
                />
              </>
            ) : (
              <>
                <Field
                  label="服务器地址"
                  value={origin}
                  onChangeText={setOrigin}
                  placeholder="http://100.x.x.x:8787"
                  keyboardType="url"
                />
                <Field
                  label="访问令牌"
                  value={token}
                  onChangeText={setToken}
                  secureTextEntry
                  placeholder="原来的访问令牌"
                />
                <Button
                  label={state.busy ? "正在连接…" : "连接 Herdr"}
                  primary
                  disabled={state.busy || !origin.trim() || !token.trim()}
                  onPress={() => {
                    void controller
                      .connect(origin, token, new AbortController().signal)
                      .then(() => {
                        if (controller.getSnapshot().connection) {
                          setToken("");
                          controller.select(null);
                          setSettings(false);
                        }
                      });
                  }}
                />
              </>
            )}
            <Text style={styles.meta}>
              通信使用现有的地址和令牌；无需新增配对步骤。
            </Text>
          </ScrollView>
        ) : selected ? (
          <>
            <View style={styles.terminalHeader}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="切换会话"
                disabled={state.busy}
                onPress={() => setSwitcher(true)}
                style={styles.switchTitle}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.sessionTitle, { flex: 1 }]}
                >
                  {titleOf(selected)}
                </Text>
                <Text style={styles.secondary}>切换 ⌄</Text>
              </Pressable>
              <View style={styles.row}>
                <Text style={styles.meta}>
                  {machineOf(selected)} ·{" "}
                  {selected.agent ? agentForApp(selected.agent) : "Shell"}
                </Text>
                <Text
                  style={[
                    styles.status,
                    { color: colors[selected.agent_status] },
                  ]}
                >
                  {statusLabels[selected.agent_status]}
                </Text>
              </View>
              <ScrollView
                horizontal
                style={keyboardOpen ? { display: "none" } : undefined}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.tools}
              >
                <Button
                  label="‹ 上一个"
                  disabled={state.busy || selectedIndex <= 0}
                  onPress={() => {
                    const agent = orderedAgents[selectedIndex - 1];
                    if (agent) openAgent(agent);
                  }}
                />
                <Button
                  label="下一个 ›"
                  disabled={
                    state.busy ||
                    selectedIndex < 0 ||
                    selectedIndex >= orderedAgents.length - 1
                  }
                  onPress={() => {
                    const agent = orderedAgents[selectedIndex + 1];
                    if (agent) openAgent(agent);
                  }}
                />
                <Button
                  label={
                    pinned.has(selected.terminal_id) ? "★ 已置顶" : "☆ 置顶"
                  }
                  disabled={!prefs.ready}
                  onPress={() => togglePin(selected)}
                />
                <Button
                  label="会话配色"
                  disabled={!prefs.ready}
                  onPress={() => {
                    Keyboard.dismiss();
                    setPaletteOpen(true);
                  }}
                />
                <Button
                  label="A−"
                  disabled={fontSize <= 10}
                  onPress={() => setFontSize((size) => size - 1)}
                />
                <Button
                  label="A＋"
                  disabled={fontSize >= 22}
                  onPress={() => setFontSize((size) => size + 1)}
                />
                <Button
                  label={copied ? "已复制" : "复制输出"}
                  disabled={!state.output}
                  onPress={() => {
                    void Clipboard.setStringAsync(state.output).then(() =>
                      setCopied(true),
                    );
                  }}
                />
              </ScrollView>
            </View>
            <TerminalOutput
              key={selected.terminal_id}
              text={state.output}
              fontSize={fontSize}
              appearance={
                preferenceKey ? prefs.appearances[preferenceKey] : undefined
              }
            />
            <View style={styles.composer}>
              {state.pending ? (
                <View style={styles.pending}>
                  <Text style={styles.secondary}>
                    上次发送结果未确认。请先核对输出，App 不会自动重发。
                  </Text>
                  <Button
                    label="已核对输出"
                    disabled={state.busy}
                    onPress={() =>
                      Alert.alert(
                        "已核对发送结果？",
                        "确认后可继续发送，不会重发上条消息。",
                        [
                          { text: "取消", style: "cancel" },
                          {
                            text: "确认",
                            onPress: () => void controller.acknowledge(),
                          },
                        ],
                      )
                    }
                  />
                </View>
              ) : null}
              {touchDialog ? (
                <AnswerDock
                  dialog={touchDialog}
                  disabled={!controlsReady || answered?.id === touchDialog.id}
                  busy={state.busy}
                  sent={answered?.id === touchDialog.id ? answered.label : null}
                  onChoose={(option) => void chooseAnswer(option)}
                  showKeyboard={showDialogKeyboard}
                  onKeyboard={() => {
                    Keyboard.dismiss();
                    setKeyboardDialog(
                      showDialogKeyboard ? null : touchDialog.id,
                    );
                  }}
                />
              ) : null}
              {!touchDialog || showDialogKeyboard ? (
                <>
                  <View
                    style={[styles.tools, keyboardOpen && { display: "none" }]}
                  >
                    {selected.agent &&
                    !["blocked", "unknown"].includes(selected.agent_status) ? (
                      <Button
                        label="消息"
                        primary={!useTerminalInput}
                        disabled={state.busy}
                        onPress={() => setManualTerminal(null)}
                      />
                    ) : null}
                    <Button
                      label="终端输入"
                      primary={useTerminalInput}
                      disabled={state.busy}
                      onPress={() => setManualTerminal(selectedID ?? null)}
                    />
                  </View>
                  {useTerminalInput ? (
                    <>
                      <Text style={styles.hint}>
                        {state.busy
                          ? "正在等待终端响应…"
                          : "↑ ↓ 选择，回车确认当前选项；Esc 取消。下方文字输入会按回车提交。"}
                      </Text>
                      {supportsInput ? (
                        <TerminalControls
                          disabled={!controlsReady}
                          onKey={pressKey}
                          compact={keyboardOpen}
                        />
                      ) : (
                        <Text style={styles.hint}>
                          电脑端网关还未启用终端控制，请更新网关后刷新。
                        </Text>
                      )}
                    </>
                  ) : selected.agent_status === "working" ? (
                    <Text style={styles.hint}>
                      Working · 可先写草稿，或切到“终端输入”直接操作。
                    </Text>
                  ) : null}
                  <View style={styles.composerRow}>
                    <TextInput
                      keyboardAppearance={scheme}
                      selectionColor={colors.accent}
                      accessibilityLabel={
                        useTerminalInput ? "终端输入并回车" : "给 Agent 的消息"
                      }
                      multiline
                      editable={prefs.ready && !state.busy}
                      value={draft}
                      maxLength={8_000}
                      onChangeText={(value) => {
                        if (preferenceKey)
                          preferences.setDraft(preferenceKey, value);
                      }}
                      placeholder={
                        useTerminalInput
                          ? "输入文字并按回车…"
                          : "给这个 Agent 发消息…"
                      }
                      placeholderTextColor={colors.muted}
                      style={[
                        styles.input,
                        styles.draft,
                        keyboardOpen && { maxHeight: 88 },
                      ]}
                    />
                    <Button
                      label={
                        state.busy
                          ? "处理中"
                          : useTerminalInput
                            ? "输入 ↵"
                            : "发送 ↑"
                      }
                      primary
                      disabled={!readyToSend || !draft.trim()}
                      onPress={() => void send()}
                    />
                  </View>
                </>
              ) : null}
            </View>
          </>
        ) : (
          <>
            <View style={styles.boardHeading}>
              <Text style={styles.heading}>工作台</Text>
              <Text style={styles.secondary}>
                {state.snapshot?.agents.length ?? 0} 个会话 · {machines.length}{" "}
                台机器
              </Text>
            </View>
            {tab === "machines" ? (
              <FlatList
                data={machines}
                keyExtractor={(item) => item.name}
                contentContainerStyle={styles.list}
                ListEmptyComponent={
                  <Text style={styles.empty}>同步后显示机器状态。</Text>
                }
                renderItem={({ item }) => (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setMachine(item.name);
                      setStatusFilter("all");
                      setTab("agents");
                    }}
                    style={styles.card}
                  >
                    <View style={styles.row}>
                      <Text style={styles.cardTitle}>{item.name}</Text>
                      <Text
                        style={[
                          styles.status,
                          {
                            color:
                              item.state === "connected"
                                ? colors.done
                                : colors.blocked,
                          },
                        ]}
                      >
                        {item.state === "connected" ? "已连接" : item.state}
                      </Text>
                    </View>
                    <Text style={styles.meta}>
                      {state.snapshot?.agents.filter(
                        (agent) => machineOf(agent) === item.name,
                      ).length ?? 0}{" "}
                      个会话
                    </Text>
                    {item.why ? (
                      <Text style={styles.secondary}>{item.why}</Text>
                    ) : null}
                  </Pressable>
                )}
              />
            ) : (
              <>
                <StatusBoard
                  counts={counts}
                  value={statusFilter}
                  onChange={setStatusFilter}
                />
                <View style={styles.searchArea}>
                  <TextInput
                    accessibilityLabel="搜索会话"
                    value={query}
                    onChangeText={setQuery}
                    placeholder="搜索项目、Agent 或机器"
                    placeholderTextColor={colors.muted}
                    style={styles.input}
                  />
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filters}
                  >
                    {["全部", ...machines.map((item) => item.name)].map(
                      (name) => (
                        <Button
                          key={name}
                          label={name}
                          primary={machine === name}
                          onPress={() => setMachine(name)}
                        />
                      ),
                    )}
                  </ScrollView>
                </View>
                <SectionList
                  sections={sections}
                  keyExtractor={(item) => item.terminal_id}
                  contentContainerStyle={styles.list}
                  stickySectionHeadersEnabled={false}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="on-drag"
                  refreshing={refreshing}
                  onRefresh={refresh}
                  ListEmptyComponent={
                    <Text style={styles.empty}>
                      {statusFilter !== "all"
                        ? `${statusTitles[statusFilter]} · 当前筛选下没有会话，点击“全部”查看其他状态。`
                        : query || machine !== "全部"
                          ? "没有符合条件的会话。"
                          : state.phase === "offline"
                            ? "暂时无法读取会话，请检查 NetBird 连接。"
                            : "当前没有会话。先在电脑的 Herdr 中打开一个终端。"}
                    </Text>
                  }
                  renderSectionHeader={({ section }) => (
                    <View style={styles.sectionHeader}>
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: colors[section.status] },
                        ]}
                      />
                      <Text style={styles.sectionTitle}>
                        {statusTitles[section.status]}
                      </Text>
                      <Text style={styles.meta}>{section.data.length}</Text>
                    </View>
                  )}
                  renderItem={({ item }) => (
                    <AgentCard
                      agent={item}
                      appearance={appearanceOf(item)}
                      pinned={pinned.has(item.terminal_id)}
                      disabled={state.busy || !prefs.ready}
                      onPin={() => togglePin(item)}
                      onOpen={() => openAgent(item)}
                    />
                  )}
                />
              </>
            )}
            <View style={styles.bottomNav}>
              <View style={styles.navItem}>
                <Button
                  label="工作台"
                  primary={tab === "agents"}
                  onPress={() => setTab("agents")}
                />
              </View>
              <View style={styles.navItem}>
                <Button
                  label={`机器 · ${machines.length}`}
                  primary={tab === "machines"}
                  onPress={() => setTab("machines")}
                />
              </View>
            </View>
          </>
        )}
        <SessionSwitcher
          visible={switcher && Boolean(selected) && !settings}
          agents={state.snapshot?.agents ?? []}
          pinned={pinned}
          disabled={state.busy || !prefs.ready}
          onClose={() => setSwitcher(false)}
          onSelect={openAgent}
          onPin={togglePin}
          appearanceOf={appearanceOf}
        />
        {paletteOpen && selected && preferenceKey && !settings ? (
          <SessionAppearanceSheet
            key={preferenceKey}
            title={titleOf(selected)}
            appearance={prefs.appearances[preferenceKey]}
            onChange={(value) =>
              preferences.setAppearance(preferenceKey, value)
            }
            onClose={() => setPaletteOpen(false)}
          />
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function App() {
  const [preferences] = useState(
    () =>
      new WorkspacePreferences({
        read: (key) => AsyncStorage.getItem(key),
        write: (key, value) => AsyncStorage.setItem(key, value),
      }),
  );
  const prefs = useSyncExternalStore(
    preferences.subscribe,
    preferences.getSnapshot,
  );
  // Load local appearance before subscribing native surfaces to its changes.
  useEffect(() => {
    void preferences.load();
  }, [preferences]);
  return (
    <SafeAreaProvider>
      <AppThemeProvider mode={prefs.theme}>
        <Client preferences={preferences} />
      </AppThemeProvider>
    </SafeAreaProvider>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    fill: { flex: 1 },
    safe: { flex: 1, backgroundColor: colors.screen },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    brand: {
      fontSize: 22,
      fontWeight: "700",
      color: colors.ink,
      letterSpacing: -0.5,
    },
    connectionLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 20,
      paddingBottom: 8,
    },
    dot: { width: 6, height: 6, borderRadius: 3 },
    refresh: {
      marginLeft: "auto",
      padding: 12,
      minHeight: 44,
      justifyContent: "center",
    },
    heading: {
      fontSize: 28,
      fontWeight: "600",
      color: colors.ink,
      letterSpacing: -0.7,
    },
    secondary: { color: colors.secondary, fontSize: 14, lineHeight: 21 },
    meta: { color: colors.muted, fontSize: 12, lineHeight: 18 },
    error: {
      color: colors.blocked,
      backgroundColor: colors.panel,
      padding: 16,
      fontSize: 14,
      lineHeight: 20,
    },
    form: { padding: 20, gap: 24 },
    field: { gap: 8 },
    input: {
      minHeight: 48,
      backgroundColor: colors.input,
      borderRadius: 8,
      padding: 12,
      fontSize: 16,
      color: colors.ink,
    },
    address: { fontFamily: "Menlo", color: colors.accent, fontSize: 14 },
    button: {
      minHeight: 44,
      minWidth: 44,
      paddingHorizontal: 12,
      paddingVertical: 12,
      backgroundColor: colors.panel,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    buttonText: { fontSize: 14, fontWeight: "500", color: colors.secondary },
    primaryButton: { backgroundColor: colors.accent },
    primaryText: { color: colors.screen, fontWeight: "600" },
    disabled: { opacity: 0.35 },
    pressed: { opacity: 0.65 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    boardHeading: { paddingHorizontal: 20, paddingTop: 12, gap: 8 },
    bottomNav: {
      flexDirection: "row",
      gap: 12,
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.line,
    },
    navItem: { flex: 1 },
    switchTitle: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 44,
    },
    searchArea: { paddingHorizontal: 20, gap: 12 },
    filters: { gap: 8, paddingBottom: 4 },
    list: { paddingHorizontal: 20, paddingBottom: 24 },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingTop: 24,
      paddingBottom: 12,
    },
    sectionTitle: { fontSize: 14, fontWeight: "600", color: colors.secondary },
    card: {
      gap: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.line,
      paddingVertical: 16,
    },
    cardTitle: {
      fontSize: 17,
      lineHeight: 24,
      fontWeight: "600",
      color: colors.ink,
      flex: 1,
    },
    chevron: { fontSize: 22, color: colors.muted },
    status: { fontSize: 12, fontWeight: "500" },
    empty: {
      paddingVertical: 40,
      fontSize: 14,
      lineHeight: 24,
      color: colors.secondary,
    },
    terminalHeader: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 12,
      gap: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.line,
    },
    sessionTitle: { fontSize: 18, fontWeight: "600", color: colors.ink },
    tools: { flexDirection: "row", gap: 8 },
    composer: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.line,
      padding: 12,
      gap: 12,
    },
    composerRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
    draft: {
      flex: 1,
      maxHeight: 144,
      paddingTop: 12,
      textAlignVertical: "top",
    },
    hint: { fontSize: 12, color: colors.muted },
    pending: { gap: 8 },
  }),
);
