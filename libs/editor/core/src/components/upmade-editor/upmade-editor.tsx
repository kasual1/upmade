import {
  Component,
  Host,
  Listen,
  Prop,
  Element,
  h,
  Method,
  Event,
  State,
  EventEmitter,
  Watch,
} from "@stencil/core";
// Makes Stencil treat @upmade/engine as a collection, so <upmade-engine> and its child
// components are compiled into this package, and loads its global HTMLUpmadeEngineElement
// type. Stencil removes this import from the output; classes come from @upmade/core.
import "@upmade/engine";
import {
  UpmadeAgent,
  UpmadeAgentPresence,
  UpmadeAgentsChangeEvent,
  UpmadeRemoteAgentPresence,
  UpmadeIconRegistry,
} from "@upmade/core";
import { UpmadeToolbarItem, migrateLegacyStorageKeys } from "@upmade/core";
import { UpmadeToolDefinition } from "@upmade/core";
import { ShapeType } from "@upmade/core";
import { UpmadeAlignment } from "@upmade/core";
import { UpmadeBaseObject, UpmadeGroup } from "@upmade/core";
import { UpmadeSelectionTool } from "@upmade/core";
import { UpmadeEraserTool } from "@upmade/core";
import { UpmadeImageTool } from "@upmade/core";
import { UpmadeBrushTool } from "@upmade/core";
import { UpmadeLineTool } from "@upmade/core";
import { UpmadeTextTool } from "@upmade/core";
import { UpmadeShapeTool } from "@upmade/core";
import { ContextMenuItem } from "@upmade/core";
import {
  UpmadeObjectConfig,
  UpmadeObjectTitlebarActionEvent,
  UpmadeCursorLabelAction,
  IUpmadeMenuItemSelectEvent,
  UpmadeCursorLabelActionEvent,
  UpmadeCursorLabelClickEvent,
  UpmadeObjectElementClickEvent,
  UpmadeObjectElementHighlight,
  UpmadeObjectElementHoverEvent,
  UpmadeObjectElementInfo,
  UpmadeObjectElementPickEvent,
  UpmadeObjectElementPickingOptions,
  UpmadeObjectTitlebarConfig,
  UpmadeObjectTitlebarMenuState,
} from "@upmade/core";
import { DEFAULT_BRUSH_CONFIG } from "@upmade/core";
import { DEFAULT_LINE_TOOL_CONFIG } from "@upmade/core";
import { DEFAULT_TEXT_CONFIG } from "@upmade/core";
import { DEFAULT_SHAPE_CONFIG } from "@upmade/core";
import { ABSOLUTE_SCALE_MAX, ABSOLUTE_SCALE_MIN } from "@upmade/core";
import { UpmadeEngineState } from "@upmade/core";
import { UpmadeSettingsConfig } from "@upmade/core";
import { UpmadeDebugInfo } from "@upmade/core";
import { IUpmadeMenuItem } from "@upmade/core";
import { UpmadeWorkspace } from "@upmade/core";
import { UpmadeKeyboardHelper } from "@upmade/core";
import { UpmadeDevicesHelper } from "@upmade/core";
import { UpmadeSyncConfig, hasRemoteSyncProvider } from "@upmade/core";
import { UpmadeAssetStorageConfig } from "@upmade/core";
import { UpmadeBaseTool } from "@upmade/core";
import {
  UpmadeBrushToolConfig,
  UpmadeLineToolConfig,
  UpmadeShapeToolConfig,
  UpmadeTextToolConfig,
  UpmadeToolConfig,
  UpmadeWidgetToolConfig,
} from "@upmade/core";
import { ActiveWorkspaceChangeEvent } from "@upmade/core";
import { DEFAULT_ASSET_STORAGE_CONFIG } from "@upmade/core";
import { EditorIsReadyEvent } from "@upmade/core";
import { UpmadeUndoState } from "@upmade/core";
import { DEFAULT_SYNC_CONFIG } from "@upmade/core";
import { ThemeName, UpmadeTheme } from "@upmade/core";
import {
  UpmadeLocale,
  UpmadeTermKey,
  UpmadeTermVars,
  LocaleCode,
} from "@upmade/core";
import { ThemeHelper } from "@upmade/core";
import { lightTheme } from "@upmade/core";
import { darkTheme } from "@upmade/core";
import { UpmadeSelectionGroup } from "@upmade/core";
import { UpmadeSelectionBox } from "@upmade/core";
import { UpmadeShortcut } from "@upmade/core";
import { UpmadeViewportState } from "@upmade/core";
import {
  ObjectsAddedEvent,
  ObjectsRemovedEvent,
  ObjectsUpdatedEvent,
} from "@upmade/core";
import { IUpmadeUser } from "@upmade/core";
import { IUpmadeIsPublicChangeEvent } from "@upmade/core";
import { UpmadeLoginConfig as UpmadeLoginConfig } from "@upmade/core";
import { LoginEvent } from "@upmade/core";
import { UpmadeNotification } from "@upmade/core";
import { ObjectHelper } from "@upmade/core";
import { UpmadeFontMap } from "@upmade/core";
import { UpmadeFontRegistry } from "@upmade/core";
import { resolveTextToolAvailableFonts } from "@upmade/core";
import { UpmadeContextMenuState } from "@upmade/core";
import { UpmadeObjectExportFormat } from "@upmade/core";
import { UpmadeSvgIconMap } from "@upmade/core";
import {
  EN_LOCALE,
  UPMADE_OBJECT_TYPE_ICONS,
  UpmadeChatBoxChip,
  UpmadeChatChipSource,
  isObjectReferenceable,
  resolveObjectTitle,
  UpmadeWidgetObject,
  UpmadeWidgetMethods,
  UpmadeWidgetRegistration,
  UpmadeWidgetDefinition,
  UpmadeWidgetTypes,
  UpmadeWidgetPatch,
  UpmadeWidgetCreateOptions,
  UpmadeWidgetActionInput,
  UpmadeWidgetActionOutput,
  UpmadeWidgetCallableAction,
  UpmadeWidgetExportFormat,
  UpmadeWidgetInfo,
  UpmadeWidgetInfoHelper,
  createWidgetToolbarItem,
} from "@upmade/core";
import { UpmadeChatSession, isUpmadeChatSession } from "@upmade/core";
import { UpmadeChatBoxMode } from "../upmade-chat-box/upmade-chat-box";
import { agentFaceMarkup } from "../../helpers/agent-face";
import { UPMADE_DEFAULT_CHAT_BOX_MENU_ITEMS, UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS, UpmadeChatBoxAgentItem, UpmadeAgentShape, UPMADE_CHAT_BOX_MENU_SELECTION_ITEM, UPMADE_CHAT_BOX_MENU_MENTION_ITEM, UPMADE_CHAT_BOX_MENU_WIDGETS_ITEM, UpmadeChatBoxAgent, UpmadeChatBoxAgentMentionItem, UpmadeChatBoxAgentMentionSelectEvent, UpmadeChatChipsChangeEvent, UpmadeChatContextConfig } from "../../utils/chat/chat-box.interface";
import { UpmadeChatChips } from "../../utils/chat/chat-chips.class";

@Component({
  tag: "upmade-editor",
  styleUrl: "upmade-editor.css",
  shadow: false,
})
export class UpmadeEditor implements UpmadeWidgetMethods {
  @Element() host!: HTMLElement;

  @Prop({ mutable: true }) scaleMax: number = ABSOLUTE_SCALE_MAX;
  @Prop({ mutable: true }) scaleMin: number = ABSOLUTE_SCALE_MIN;
  @Prop({ mutable: true }) lockDrawingScale: boolean = true;
  @Prop({ mutable: true }) viewportBoundaryLeft: number = -Infinity;
  @Prop({ mutable: true }) viewportBoundaryRight: number = Infinity;
  @Prop({ mutable: true }) viewportBoundaryTop: number = -Infinity;
  @Prop({ mutable: true }) viewportBoundaryBottom: number = Infinity;
  @Prop({ mutable: true }) debugInfo: UpmadeDebugInfo = {
    showViewportInfo: false,
    showObjectInfo: false,
    showSyncProviderInfo: true,
    showMigrationInfo: true,
    showAssetResolverInfo: false,
  };
  @Prop() user?: IUpmadeUser;
  /**
   * What the current user is doing, e.g. `'typing…'` or a message they typed. Collaborators see it in place of the
   * user's name on the cursor label, like an agent's status; unset or `''` shows the name.
   */
  @Prop() userStatus?: string;
  /**
   * Buttons after the name or status on collaborators' cursor labels, e.g. to follow a user. None by default.
   * Clicks call the action's `onClick` and emit `cursorLabelAction`.
   */
  @Prop() userCursorActions?: UpmadeCursorLabelAction[];
  @Prop() activeUsers?: IUpmadeUser[];
  /**
   * The tools of the toolbar. `createWidgetToolbarItem()`, part of the default, offers the registered widgets and is
   * hidden without any. Add it to an own list, or `createWidgetToolbarItem(widget)` for a single one.
   */
  @Prop() toolbarItems: UpmadeToolbarItem[] = [
    {
      name: "selection",
      type: "tool",
      isDefault: true,
      tool: UpmadeSelectionTool,
      icon: "cursor",
    },
    {
      name: "brush",
      type: "tool",
      tool: UpmadeBrushTool,
      icon: "pen",
      config: DEFAULT_BRUSH_CONFIG,
    },
    {
      name: "eraser",
      type: "tool",
      tool: UpmadeEraserTool,
      icon: "eraser",
    },
    {
      name: "line",
      type: "tool",
      tool: UpmadeLineTool,
      icon: "arrow",
      config: DEFAULT_LINE_TOOL_CONFIG,
    },
    {
      name: "shape",
      type: "tool",
      tool: UpmadeShapeTool,
      icon: "shapeRectangle",
      config: DEFAULT_SHAPE_CONFIG,
      subOptions: [
        {
          id: "rectangle",
          icon: "shapeRectangle",
          label: "Rectangle",
          value: ShapeType.Rectangle,
          toolProperty: "shapeType",
        },
        {
          id: "ellipse",
          icon: "shapeEllipse",
          label: "Ellipse",
          value: ShapeType.Ellipse,
          toolProperty: "shapeType",
        },
        {
          id: "triangle",
          icon: "shapeTriangle",
          label: "Triangle",
          value: ShapeType.Triangle,
          toolProperty: "shapeType",
        },
      ],
    },
    {
      name: "text",
      type: "tool",
      tool: UpmadeTextTool,
      icon: "type",
      config: DEFAULT_TEXT_CONFIG,
    },
    {
      name: "image",
      type: "tool",
      tool: UpmadeImageTool,
      icon: "image",
    },
    createWidgetToolbarItem(),
    {
      name: "config",
      type: "config",
    },
  ];

  @Prop() globalContextMenuItems: ContextMenuItem[] = [
    {
      label: "menu.paste",
      icon: "paste",
      action: (menu) => this.engineRef.paste(menu.x, menu.y),
    },
    {
      label: "menu.selectAll",
      icon: "selectAll",
      action: () => this.selectAllObjectsInViewport(),
    },
  ];

  @Prop() objectContextMenuItems: ContextMenuItem[] = [
    {
      label: "menu.copy",
      icon: "copy",
      group: "clipboard",
      action: () => this.engineRef.copy(),
    },
    {
      label: "menu.cut",
      icon: "cut",
      group: "clipboard",
      action: () => this.engineRef.cut(),
    },
    {
      label: "menu.paste",
      icon: "paste",
      group: "clipboard",
      action: (menu, _) => this.engineRef.paste(menu.x, menu.y),
    },
    {
      label: "menu.export",
      icon: "upload",
      group: "clipboard",
      isVisible: (_, objects) => this.canExportObjects(objects),
      action: (_, objects) => {
        const format = this.getPreferredExportFormat(objects);
        if (!format) {
          return;
        }

        void this.engineRef.exportSelectedObject(format);
      },
    },
    {
      label: "menu.export",
      icon: "upload",
      group: "clipboard",
      isVisible: (_, objects) =>
        !!this.getOnlyWidget(objects)?.exports.length,
      getChildren: (objects) => this.getWidgetExportItems(objects),
    },
    {
      label: "widget.reload",
      icon: "refresh",
      group: "other",
      isVisible: (_, objects) => !!this.getOnlyWidget(objects)?.definition,
      action: (_, objects) => this.getOnlyWidget(objects)?.session.reload(),
    },
    {
      label: "menu.order",
      icon: "ordering",
      group: "other",
      children: [
        {
          label: "menu.bringToFront",
          icon: "bringToFront",
          action: () => this.engineRef.bringToFront(),
        },
        {
          label: "menu.sendToBack",
          icon: "sendToBack",
          action: () => this.engineRef.sendToBack(),
        },
        {
          label: "menu.moveUp",
          icon: "arrowUpFromDot",
          action: () => this.engineRef.bringForward(),
        },
        {
          label: "menu.moveDown",
          icon: "arrowDownFromDot",
          action: () => this.engineRef.sendBackward(),
        },
      ],
    },
    {
      label: "menu.align",
      icon: "align",
      group: "other",
      children: [
        {
          label: "menu.alignLeft",
          icon: "alignStartVertical",
          action: () =>
            this.engineRef.alignObjects(UpmadeAlignment.StartHorizontal),
        },
        {
          label: "menu.alignCenterHorizontal",
          icon: "alignCenterHorizontal",
          action: () =>
            this.engineRef.alignObjects(UpmadeAlignment.CenterHorizontal),
        },
        {
          label: "menu.alignRight",
          icon: "alignEndVertical",
          action: () =>
            this.engineRef.alignObjects(UpmadeAlignment.EndHorizontal),
        },
        {
          label: "menu.alignTop",
          icon: "alignStartHorizontal",
          action: () =>
            this.engineRef.alignObjects(UpmadeAlignment.StartVertical),
        },
        {
          label: "menu.alignCenterVertical",
          icon: "alignCenterVertical",
          action: () =>
            this.engineRef.alignObjects(UpmadeAlignment.CenterVertical),
        },
        {
          label: "menu.alignBottom",
          icon: "alignEndHorizontal",
          action: () =>
            this.engineRef.alignObjects(UpmadeAlignment.EndVertical),
        },
      ],
    },
    {
      label: "menu.group",
      icon: "group",
      group: "other",
      children: [
        {
          label: "menu.group",
          icon: "group",
          action: (_, objects) => this.engineRef.group(objects),
        },
        {
          label: "menu.ungroup",
          icon: "ungroup",
          action: (_, objects) => {
            const groups = objects.filter(
              (object): object is UpmadeGroup =>
                object.__class__ === "UpmadeGroup",
            );
            this.engineRef.ungroup(groups);
          },
        },
      ],
    },
    {
      label: "menu.delete",
      icon: "delete",
      group: "edit",
      action: () => this.engineRef.delete(),
    },
  ];

  /**
   * The widgets that can be used on the board: packages built with `@upmade/widget-kit`, or `{ widget, network, services }`
   * to approve the servers and services one asks for. Widgets on the board whose package is missing keep their data and
   * show a placeholder.
   */
  @Prop() widgets?: readonly UpmadeWidgetRegistration[];
  @Watch("widgets")
  onWidgetsChange() {
    // At once instead of with the next render, so that `addWidget()` can follow in the next line.
    if (this.engineRef) {
      this.engineRef.widgets = this.widgets;
      void this.refreshRegisteredWidgets();
    }
  }

  /** The registered widgets as the insert menus show them. */
  @State() registeredWidgets: UpmadeWidgetInfo[] = [];

  /**
   * Configures how objects behave, in one place for all objects: which objects get a titlebar,
   * and which can be rotated or resized. Each option is a boolean or a function of the object.
   */
  @Prop() objectConfig?: UpmadeObjectConfig;
  // = {
  //   hasTitlebar: (object) =>
  //     object.__class__ === "UpmadeGroup" || object.__class__ === "UpmadeText",
  //   isRotatable: (object) =>
  //     object.__class__ !== "UpmadeGroup" && object.__class__ !== "UpmadeText",
  // };

  /**
   * Content of the titlebar rendered above every object for which `objectConfig.hasTitlebar`
   * is true. The same configuration applies to all objects. Leave unset to disable titlebars.
   */
  @Prop() objectTitlebar?: UpmadeObjectTitlebarConfig;
  //  = {
  //   left: [
  //     { id: "title", type: "title", isEditable: true },
  //     {
  //       id: "size",
  //       type: "text",
  //       tone: "muted",
  //       minBarWidth: 120, // hide the dimensions when the bar gets narrow
  //       text: ({ size }) =>
  //         `${Math.round(size.width)} × ${Math.round(size.height)}`,
  //     },
  //   ],
  //   right: [
  //     {
  //       id: "more",
  //       type: "menu",
  //       icon: "ellipsisVertical",
  //       tooltip: "More",
  //       items: [
  //         { id: "duplicate", label: "Duplicate"},
  //         {
  //           id: "export",
  //           label: "Export",
  //           action: ({ object }) => console.log("Export object", object.id)
  //         },
  //         {
  //           id: "ungroup",
  //           label: "Ungroup",
  //           action: ({ object }) =>
  //             this.engineRef.ungroup([object as UpmadeGroup]),
  //           isDisabled: ({ objectType }) => objectType !== "UpmadeGroup",
  //         },
  //       ],
  //     },
  //     { id: "play", type: "button", icon: "play", tooltip: "Play" },
  //   ],
  // };

  @Prop() moreMenuItems?: IUpmadeMenuItem[] = [
    {
      id: "share",
      label: "menu.share",
      icon: "share",
      isVisible: async () => hasRemoteSyncProvider(this.syncConfig),
      action: () => {
        if (!this.isLoggedIn && this.loginConfig) {
          this.openLoginDialog();
          return;
        }
        this.shareDialogRef.open();
      },
    },
    {
      id: "export",
      label: "menu.export",
      icon: "upload",
      action: async () => {
        const preview = await this.engineRef.getScreenshot("png");
        this.exportRef.open(preview ?? undefined);
      },
    },
    {
      id: "import",
      label: "menu.import",
      icon: "download",
      action: () => this.engineRef.importFromFile(),
    },
    {
      id: "settings",
      label: "menu.settings",
      icon: "settings",
      action: () => this.settingsRef.open(),
    },
  ];

  @Prop() themes?: UpmadeTheme[];
  @Prop({ mutable: true }) theme: ThemeName = "light";
  /** The current locale (language) code applied to the editor, e.g. 'en', 'de', 'fr'. */
  @Prop({ mutable: true }) locale: LocaleCode = "en";
  /** An array of available locale definitions (with optional partial term overrides). */
  @Prop() locales?: UpmadeLocale[];
  /** The locale used to resolve terms missing from the active locale. */
  @Prop() fallbackLocale: LocaleCode = "en";
  @Prop() customSvgIcons: UpmadeSvgIconMap = {};
  /**
   * Registers fonts for runtime usage (for example custom object rendering).
   * Text-tool config tooltip options are controlled via toolbarItems[].config.availableFonts.
   */
  @Prop() customFonts: UpmadeFontMap = {};
  @Prop({ mutable: true }) isPanningEnabled: boolean = true;
  @Prop({ mutable: true }) isZoomingEnabled: boolean = true;
  @Prop() isToolbarVisible: boolean = true;
  @Prop() isChatBoxVisible: boolean = false;
  /**
   * Whether the chat box offers "Add agent" above it (a small "+" after the agents once there are some) and its right
   * Alt+"+" shortcut. Off by default; agents on the board can still be picked above the chat box and by the labels of
   * their cursors.
   */
  @Prop() isChatBoxAddAgentVisible: boolean = false;
  /** Initial chat box mode. A collapsed chat box expands automatically when its text overflows one row. */
  @Prop() chatBoxMode: UpmadeChatBoxMode = "collapsed";
  /**
   * Text to put in the chat box, e.g. a suggested prompt. It is put there when the chat box appears and whenever this
   * prop changes; the user can edit it, and sending a prompt clears it as usual.
   */
  @Prop() chatBoxValue?: string;
  @Watch("chatBoxValue")
  onChatBoxValueChange() {
    this.applyChatBoxValue(this.chatBoxElement);
  }
  /**
   * The agent the chat box's prompts start addressed to, selected above the chat box. Either the `id` of an item of
   * `chatBoxAgentItems` (e.g. `'pink'`): a new agent of that item joins the board as when it is picked with "Add agent",
   * or the one there already is selected. Or the ID of a local agent on the board, e.g. one of `agents`: it is selected.
   * An ID that matches neither yet waits until it does, e.g. until an agent of `agents` is on the board.
   * Applied once the editor is ready and the chat box shows, and whenever this prop changes; the user can pick another
   * agent or let go of it.
   */
  @Prop() chatBoxAgentId?: string;
  @Watch("chatBoxAgentId")
  onChatBoxAgentIdChange() {
    this.isChatBoxAgentIdPending = true;
    this.applyChatBoxAgent();
  }
  /** Whether `chatBoxAgentId` still has to be applied: once per value, and again each time the chat box appears. */
  private isChatBoxAgentIdPending = true;
  /**
   * The agents the chat box offers to add, with "Add agent" above it (see `isChatBoxAddAgentVisible`). Each pick adds
   * a new agent of the item to the board, named after its `label` (a term key or plain text), in its `color` and with
   * its `shape` as its face. Its ID is `upmade-chat-box-agent-<id>`, with `-2`, `-3` and so on
   * while that is taken. Defaults to pink, green and yellow (`UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS`). `[]` offers none;
   * agents on the board can still be addressed. Of items with the same `id`, only the first is used.
   * Set a new array to change it: changes inside the array are not seen. Agents on the board keep their name, colour
   * and face.
   */
  @Prop() chatBoxAgentItems: UpmadeChatBoxAgentItem[] = [...UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS];
  @Watch("chatBoxAgentItems")
  onChatBoxAgentItemsChange() {
    this.applyChatBoxAgent();
  }
  /**
   * Agents to put on the board, e.g. `[new UpmadeAgent({ id: 'helper', name: 'Helper' })]`. Each one that is not on
   * the board is added once the editor is ready, as with `addAgent()`. When a new array leaves out an agent this
   * property added, that agent is removed, as with `removeAgent()`. Agents added otherwise, with `addAgent()` or by the
   * user in the chat box, are never removed by it. Set a new array to change it: changes inside the array are not seen.
   */
  @Prop() agents?: UpmadeAgent[];
  @Watch("agents")
  onAgentsChange() {
    void this.reconcileAgents();
    this.applyChatBoxAgent();
  }
  /** IDs of the agents the `agents` property added, the only ones it removes again. */
  private readonly agentsPropAddedIds = new Set<string>();
  /** Whether `agents` is being applied, and whether it has to be applied again after that. */
  private isReconcilingAgents = false;
  private isAgentsReconcileQueued = false;
  /**
   * Items of the chat box's "+" menu, left of the input. An item with `children` drills down: the menu stays open and
   * slides in its children (any depth) with a back button. Defaults to "Objects", "File", "Mention" and "Widgets"
   * (`UPMADE_DEFAULT_CHAT_BOX_MENU_ITEMS`): "Objects" (`UPMADE_CHAT_BOX_MENU_SELECTION_ITEM`) turns chips for the selected
   * objects on or off (`isSelectionReferenced`) and shows a check mark while they are on.
   * "File" (`UPMADE_CHAT_BOX_MENU_FILE_ITEM`) does nothing of its own: handle it in `chatBoxMenuItemSelect`. "Mention"
   * (`UPMADE_CHAT_BOX_MENU_MENTION_ITEM`) types `@` into the chat box, which opens its `@` menu; it shows only while `@`
   * mentions are on (`chatContext.agentMentions`). "Widgets" (`UPMADE_CHAT_BOX_MENU_WIDGETS_ITEM`) adds a widget to the
   * middle of the board; it is the widget itself if only one can be inserted, and hidden without any. Agents are not in
   * this menu: they are added with "Add agent" above the chat box. An item's `action` runs with its parent when it is picked.
   * `[]` hides the "+".
   */
  @Prop() chatBoxMenuItems: IUpmadeMenuItem[] = [...UPMADE_DEFAULT_CHAT_BOX_MENU_ITEMS];
  /** Whether the chat box shows its progress ring and turns its send button into a stop button. */
  @Prop() isChatBoxLoading: boolean = false;
  /**
   * Whether the selected objects are references of the next prompt: each one shows as a chip above the chat box, and
   * the session sends their names and IDs with the prompt. Users switch it with "Objects" in the chat box's "+" menu,
   * which emits `isSelectionReferencedChange` with the new value, so an app that binds this can keep its value in step.
   * Which objects can be referenced is decided by `objectConfig.isReferenceable`. Defaults to `false`.
   */
  @Prop({ mutable: true }) isSelectionReferenced: boolean = false;
  @Watch("isSelectionReferenced")
  onIsSelectionReferencedChange() {
    this.configureChatChips();
  }
  /**
   * Configures the references of the next prompt and the chips that show them above the chat box. With
   * `isSelectionReferenced` on, elements picked inside a selected object replace its reference with one per element.
   * The agent the prompts are addressed to shows above the chat box, not among these chips.
   */
  @Prop() chatContext?: UpmadeChatContextConfig;
  @Watch("chatContext")
  onChatContextChange() {
    this.applyChatContext();
  }
  /** The `chatContext` the chips were last configured with, see `applyChatContext`. */
  private appliedChatContext?: UpmadeChatContextConfig;
  private hasAppliedChatContext = false;
  /** The `isSelectionReferenced` the chips were last configured with, see `configureChatChips`. */
  private appliedSelectionReferenced?: boolean;
  /**
   * Configures the chips with `chatContext` and `isSelectionReferenced`, once per value: from `componentWillLoad`, the
   * watchers and `componentWillRender`, since frameworks such as Angular set them after `componentWillLoad` but before
   * Stencil runs @Watch handlers.
   */
  private applyChatContext(): void {
    const context = this.chatContext;
    if (this.hasAppliedChatContext && context === this.appliedChatContext && this.isSelectionReferenced === this.appliedSelectionReferenced) {
      return;
    }
    this.hasAppliedChatContext = true;
    this.appliedChatContext = context;
    this.configureChatChips();
  }
  @Watch("objectConfig")
  @Watch("objectTitlebar")
  onChatChipInputsChange() {
    this.chatChipsState.refresh();
  }
  /**
   * A chat session the chat box sends its prompts to, with the chat box chips as what they refer to. A prompt to the
   * addressed agent goes to `forAgent(agent)` instead. While the prompt of the addressed agent runs, or without one the
   * session's own, the chat box shows its progress and its stop button stops it; other agents keep working. Call
   * `preventDefault()` on `chatSubmit` to send a prompt yourself.
   */
  @Prop() chatSession?: UpmadeChatSession | null;
  @Watch("chatSession")
  onChatSessionChange() {
    // The engine binds the session to the canvas. It gets it now rather than with the next render: a prompt sent
    // before that render would find the session unbound and be lost.
    if (this.engineRef) {
      this.engineRef.chatSession = this.chatSession;
    }
    this.subscribeChatSession();
  }
  @Prop() isUtilityPanelVisible: boolean = true;
  @Prop() isWorkspaceManagerVisible: boolean = true;
  @Prop() isMoreMenuVisible: boolean = true;
  @Prop() isZoomPanelVisible: boolean = true;
  /** Whether the Upmade watermark (the Upmade mark and "upmade.io") is shown. Keeping it visible helps support the project. */
  @Prop() isWatermarkVisible: boolean = true;
  @Prop() syncConfig?: UpmadeSyncConfig = DEFAULT_SYNC_CONFIG;
  @Prop() assetStorageConfig?: UpmadeAssetStorageConfig =
    DEFAULT_ASSET_STORAGE_CONFIG;

  /** The element to use as the target for the cursor. Defaults to the editor container if not set. */
  @Prop() cursorTarget?: HTMLElement;

  /** Optional login configuration. When provided, a "Sign in" button is shown that opens a login dialog with the configured providers. */
  @Prop() loginConfig?: UpmadeLoginConfig;

  /** Optional unique identifier for namespacing storage keys across multiple editor instances. */
  @Prop() editorId?: string;

  /** Optional workspace ID to set as active. If provided, the editor will automatically activate the workspace with this ID. */
  @Prop() activeWorkspaceId?: string;

  /** Authoritative workspace catalog for this editor instance. When provided, provider-only workspaces are hidden but not deleted. */
  @Prop() workspaces?: UpmadeWorkspace[];

  @Event() isReady!: EventEmitter<EditorIsReadyEvent>;
  @Event() activeWorkspaceChange!: EventEmitter<ActiveWorkspaceChangeEvent>;
  @Event() objectsChange!: EventEmitter<UpmadeBaseObject[]>;
  /** Emitted when objects are added. `source` is set when an agent made the change. */
  @Event() objectsAdded!: EventEmitter<ObjectsAddedEvent>;
  /** Emitted when objects are removed. `source` is set when an agent made the change. */
  @Event() objectsRemoved!: EventEmitter<ObjectsRemovedEvent>;
  /** Emitted when objects are updated. `source` is set when an agent made the change. */
  @Event() objectsUpdated!: EventEmitter<ObjectsUpdatedEvent>;
  @Event() objectsSelectionChange!: EventEmitter<UpmadeBaseObject[]>;
  @Event() undoStateChange!: EventEmitter<UpmadeUndoState>;
  @Event() themeChange!: EventEmitter<ThemeName>;
  @Event() localeChange!: EventEmitter<LocaleCode>;
  @Event() viewportChange!: EventEmitter<UpmadeViewportState>;
  @Event() logout!: EventEmitter<void>;
  @Event() login!: EventEmitter<LoginEvent>;
  @Event() isPublicChange!: EventEmitter<IUpmadeIsPublicChangeEvent>;
  @Event() awarenessChange!: EventEmitter<Map<number, Record<string, any>>>;
  /**
   * Emitted with the chat box text when the user submits it. With a `chatSession`, the prompt is sent to it
   * unless a listener calls `preventDefault()`. With the agent chip, the agent is added to the board unless it is
   * there, and the prompt runs as that agent (`chatSession.forAgent(agent)`); `preventDefault()` stops both.
   * `chatBoxAgentChipChange` tells which agent chip (if any) the prompt is sent with; it stays for the next prompts.
   */
  @Event({ cancelable: true }) chatSubmit!: EventEmitter<string>;
  /**
   * Emitted when the user stops the current chat response: the response of the agent the chat box addresses (its
   * `forAgent()` session), or without one the `chatSession`'s own. Other agents keep working.
   */
  @Event() chatStop!: EventEmitter<void>;
  /**
   * Emitted with the editor's agent chip whenever the agent the chat box's prompts are addressed to changes: the user
   * picked one with "Add agent", clicked one above the chat box or its cursor label, or pressed Alt+Q. Emitted with
   * `null` when they let go of it by clicking it again or with Backspace in the empty input. When the agent leaves the
   * board, e.g. with its remove button, the next agent above the chat box takes over (the one before it if it was last),
   * or `null` with none left. The agent stays addressed across prompts. Its `agentId` is the agent the prompts are
   * addressed to. Use it to route prompts yourself, without a `chatSession` or after `preventDefault()` on `chatSubmit`.
   */
  @Event() chatBoxAgentChipChange!: EventEmitter<UpmadeChatBoxChip | null>;
  /**
   * Emitted with the reference whose chip's remove button the user activated. The editor removes the reference
   * unless a listener calls `preventDefault()`.
   */
  @Event({ cancelable: true }) chatReferenceRemove!: EventEmitter<UpmadeChatBoxChip>;
  /** Emitted whenever the references of the next prompt change, for any reason. */
  @Event() chatReferencesChange!: EventEmitter<UpmadeChatChipsChangeEvent>;
  /** Emitted with the new value when the user switches `isSelectionReferenced` with "Objects" in the "+" menu. */
  @Event() isSelectionReferencedChange!: EventEmitter<boolean>;
  /**
   * Emitted when agents are added or removed, or when what is shown of them changes
   * (name, color, avatar, status, visibility, activity). Never emitted for plain cursor motion.
   */
  @Event() agentsChange!: EventEmitter<UpmadeAgentsChangeEvent>;
  /** Emitted when a button or a menu item in an object titlebar is clicked. */
  @Event()
  objectTitlebarAction!: EventEmitter<UpmadeObjectTitlebarActionEvent>;
  /**
   * Emitted when a button on a cursor label is clicked (after the button's own `onClick`), e.g. the "X" that
   * sends an agent back behind its chip in the chat box. See `UpmadeAgent.cursorActions` and the `userCursorActions` prop.
   */
  @Event()
  cursorLabelAction!: EventEmitter<UpmadeCursorLabelActionEvent>;
  /**
   * Emitted when the label of a local agent's cursor is clicked (not one of its buttons). While the chat box shows, the
   * agent becomes the selected one above it, and the chat box's prompts go to it.
   */
  @Event()
  cursorLabelClick!: EventEmitter<UpmadeCursorLabelClickEvent>;
  /**
   * Emitted when an item of the chat box's "+" menu is picked, after its `action` (for "Objects", once selection chips
   * were switched on or off; for "Mention", once `@` was typed). `detail.item.id` is `'selection'`, `'file'` or
   * `'mention'` for the default items; `detail.parent` is the item's parent (`null` on the top level).
   */
  @Event()
  chatBoxMenuItemSelect!: EventEmitter<IUpmadeMenuItemSelectEvent>;
  /**
   * Emitted when the pointer moves onto another element inside the content of an interactive (selected) object,
   * such as an iframe object, and with `element: null` when it leaves the content or the object stops being interactive.
   */
  @Event()
  objectElementHover!: EventEmitter<UpmadeObjectElementHoverEvent>;
  /** Emitted when the user clicks an element inside the content of an interactive (selected) object. The click works as usual. */
  @Event()
  objectElementClick!: EventEmitter<UpmadeObjectElementClickEvent>;
  /** Emitted when the user picks an element inside an object that is picking elements, see `setObjectElementPicking`. */
  @Event()
  objectElementPick!: EventEmitter<UpmadeObjectElementPickEvent>;
  @State() isEngineReady: boolean = false;
  /** Whether the bound chat session or one of its `forAgent()` sessions (e.g. the agent chip's) runs a prompt. */
  @State() isChatSessionRunning: boolean = false;
  /**
   * IDs of the agents working on a prompt: in the bound session or one of its `forAgent()` sessions, or just sent one
   * and still joining the board. Each agent works on its own, so several can work at once.
   */
  @State() runningChatAgentIds: string[] = [];
  /** Whether the bound session's own prompt runs, the one the chat box sends while it addresses no agent. */
  @State() isUserChatSessionRunning: boolean = false;
  /** Agents a prompt was sent to that are still joining the board, before their session runs it. */
  private readonly startingChatBoxAgentIds = new Set<string>();
  /**
   * The agent the chat box's prompts are addressed to, until let go of: a new agent picked with "Add agent" above the
   * chat box, or an agent on the board selected above the chat box.
   */
  @State() chatBoxAgent: UpmadeChatBoxAgentTarget | null = null;
  private chatBoxAgentChipCache: UpmadeChatBoxChip | null = null;
  /** The "+" menu items as shown, with "Objects" checked or not, for the items and state they were made from. */
  private renderedChatBoxMenuItemsCache: { items: IUpmadeMenuItem[]; isOn: boolean; mentions: boolean; widgets: UpmadeWidgetInfo[]; shown: IUpmadeMenuItem[]; selectionItem?: IUpmadeMenuItem } | null = null;
  private renderedChatBoxChipsCache: { agentChip: UpmadeChatBoxChip | null; appChips: UpmadeChatBoxChip[]; chips: UpmadeChatBoxChip[] } | null = null;
  /** The agents on the board as the engine reports them: this editor's and collaborators'. */
  @State() agentPresences: (UpmadeAgentPresence | UpmadeRemoteAgentPresence)[] = [];
  /** The chat box while it shows: agents come out from behind it when added and go back behind it when removed. */
  @State() chatBoxElement?: HTMLElement;
  @State() isToolbarReady: boolean = false;
  @State() isWorkspaceManagerReady: boolean = false;
  @State() availableWorkspaces: UpmadeWorkspace[] = [];
  @State() activeWorkspace?: UpmadeWorkspace;
  @State() isVirtualKeyboardOpen: boolean = false;
  @State() undoState: UpmadeUndoState | null = null;
  @State() isBackToContentButtonVisible: boolean = false;
  /** Counts `objectsInViewportChange` events, so an older one answered late cannot overwrite a newer one. */
  private objectsInViewportChangeRequest = 0;
  /** Localized strings for editor-owned UI (e.g. the more menu), resolved from the active locale. */
  @State() resolvedTerms: Partial<Record<UpmadeTermKey, string>> = {};
  @Watch("resolvedTerms")
  onResolvedTermsChange() {
    this.chatChipsState.refresh();
    // A default agent of `chatBoxAgentId` is named in the active locale.
    this.applyChatBoxAgent();
  }
  /** The chips above the chat box, mirrored from `chatChipsState` so the box re-renders. */
  @State() chatChips: UpmadeChatBoxChip[] = [];
  /** Available locales as `{ code, label }` options for the settings language selector. */
  @State() availableLocaleOptions: { code: LocaleCode; label: string }[] = [];
  @State() currentZoomPercent: number = 100;
  @State() shortcuts: Omit<UpmadeShortcut, "action" | "condition">[] = [];

  /** Shortcuts handled by editor-level components (not the engine), shown alongside engine shortcuts. */
  @State() editorShortcuts: Omit<UpmadeShortcut, "action" | "condition">[] = [
    { key: "i", ctrl: true, label: "Focus Chat Box", category: "General" },
  ];
  @State() currentIsPublic: boolean = false;
  @State() isEditorVisible: boolean = false;
  @State() activeNotification?: UpmadeNotification;
  @State() isNotificationDismissing: boolean = false;
  @State() contextMenuState?: UpmadeContextMenuState;
  @State() objectTitlebarMenuState?: UpmadeObjectTitlebarMenuState;
  @State() resolvedMoreMenuItems: IUpmadeMenuItem[] = [];
  private notificationDismissTimeout?: ReturnType<typeof setTimeout>;
  private notificationDismissAnimationTimeout?: ReturnType<typeof setTimeout>;
  private readonly notificationDisplayDurationMs = 5000;
  private readonly notificationDismissAnimationDurationMs = 180;
  private isNotificationHovered: boolean = false;
  private customFontsLoadVersion: number = 0;
  private customFontsReady: Promise<void> = Promise.resolve();

  @Watch("isEngineReady")
  onIsEngineReady(newValue: boolean) {
    if (newValue) {
      void this.reconcileAgents();
      this.applyChatBoxAgent();
    }
    if (newValue && this.isToolbarReady) {
      this.checkIsReady();
    }
  }

  @Watch("isToolbarReady")
  onIsToolbarReady(newValue: boolean) {
    if (newValue && this.isEngineReady) {
      this.checkIsReady();
    }
  }

  @Watch("availableWorkspaces")
  onAvailableWorkspacesChange(newWorkspaces: UpmadeWorkspace[]) {
    const activeWorkspace = this.activeWorkspace;

    if (activeWorkspace) {
      const updatedActiveWorkspace = newWorkspaces.find(
        (ws) => ws.id === activeWorkspace.id,
      );
      if (
        updatedActiveWorkspace &&
        updatedActiveWorkspace !== activeWorkspace
      ) {
        this.activeWorkspace = updatedActiveWorkspace;
      }
    }
    // If activeWorkspaceId is set, try to keep it in sync with the updated workspaces list
    if (this.activeWorkspaceId) {
      const workspaceWithId = newWorkspaces.find(
        (ws) => ws.id === this.activeWorkspaceId,
      );
      if (workspaceWithId && workspaceWithId !== this.activeWorkspace) {
        this.activeWorkspace = workspaceWithId;
      }
    }
  }

  @Watch("activeWorkspace")
  onActiveWorkspaceChange(workspace?: UpmadeWorkspace, previous?: UpmadeWorkspace) {
    this.updateCurrentIsPublic();
    if (previous && workspace?.id !== previous.id) {
      // Objects of another board are gone: so are their chips. Judged by the
      // object's own workspace, as the engine may show the new board, and the user use it, before this change arrives.
      const isElsewhere = (object?: UpmadeBaseObject) => !!object?.workspaceId && object.workspaceId !== workspace?.id;
      this.forgetChatObjects(this.chatChipsState.objects.filter(isElsewhere).map((object) => object.id));
      // The app's own chips only name their object: look it up.
      const known = new Set(this.chatChipsState.objects.map((object) => object.id));
      const unknown = this.chatChipsState.chips.map((chip) => chip.objectId).filter((id): id is string => !!id && !known.has(id));
      if (unknown.length > 0) {
        void this.forgetChipObjectsElsewhere([...new Set(unknown)], workspace?.id);
      }
    }
  }

  /** Forgets the chips of objects that are not on the given workspace, or not found at all. */
  private async forgetChipObjectsElsewhere(ids: string[], workspaceId?: string): Promise<void> {
    const gone: string[] = [];
    for (const id of ids) {
      let object: UpmadeBaseObject | null = null;
      try {
        object = await this.engineRef.getObjectById(id);
      } catch {
        object = null;
      }
      if (!object || (object.workspaceId && object.workspaceId !== workspaceId)) {
        gone.push(id);
      }
    }
    this.forgetChatObjects(gone);
  }

  @Watch("customFonts")
  onCustomFontsChange(newValue: UpmadeFontMap) {
    void this.registerCustomFonts(newValue);
  }

  @Watch("customSvgIcons")
  onCustomSvgIconsChange(newValue: UpmadeSvgIconMap | undefined) {
    this.registerCustomSvgIcons(newValue);
  }

  @Watch("moreMenuItems")
  onMoreMenuItemsChange() {
    this.recomputeMoreMenuItems();
  }

  @Watch("syncConfig")
  onSyncConfigChange() {
    this.recomputeMoreMenuItems();
  }

  @Watch("loginConfig")
  onLoginConfigChange() {
    this.recomputeMoreMenuItems();
  }

  @Watch("user")
  onUserChange() {
    this.recomputeMoreMenuItems();
  }

  @Watch("activeWorkspaceId")
  onActiveWorkspaceIdChange(newId?: string) {
    // If no ID is provided, do nothing (allows other logic to control activeWorkspace)
    if (!newId) {
      return;
    }
    // If workspaces are not loaded yet, the watch will fire again once they are
    if (this.availableWorkspaces.length === 0) {
      return;
    }
    // Find the workspace with the matching ID
    const workspace = this.availableWorkspaces.find((ws) => ws.id === newId);
    if (workspace) {
      // Only update if it's different from the current activeWorkspace
      if (workspace !== this.activeWorkspace) {
        this.activeWorkspace = workspace;
      }
    } else {
      console.warn(`[UpmadeEditor] No workspace found with ID: ${newId}`);
    }
  }

  @Watch("theme")
  onCurrentThemeChange() {
    this.applyTheme();
    setTimeout(() => this.setOsSpecificCssVariables(), 0);
    if (this.engineRef) {
      this.engineRef.saveSettings(this.currentSettingsConfig);
    }
  }

  @Watch("themes")
  onThemesChange() {
    this.applyTheme();
  }

  @Watch("locale")
  onLocaleChange(newValue: LocaleCode) {
    if (this.engineRef) {
      this.engineRef.setLocale(newValue);
      this.engineRef.saveSettings(this.currentSettingsConfig);
      void this.refreshLocalizedTerms();
    }
  }

  @Watch("locales")
  onLocalesChange(newValue?: UpmadeLocale[]) {
    if (this.engineRef) {
      void this.engineRef
        .configureLocales(newValue)
        .then(() => this.refreshLocalizedTerms());
    }
  }

  /**
   * Refreshes the editor-owned localized strings (e.g. the more menu and the
   * strings forwarded to child UI components) from the engine's localization
   * manager for the active locale.
   */
  private async refreshLocalizedTerms(): Promise<void> {
    if (!this.engineRef) {
      return;
    }
    const resolvedLocale = await this.engineRef.getLocale();
    if (resolvedLocale !== this.locale) {
      // Auto-selected because the previous locale isn't in the (possibly replaced) available set.
      this.locale = resolvedLocale;
      this.localeChange.emit(resolvedLocale);
    }
    this.resolvedTerms = await this.engineRef.getResolvedTerms();
    this.availableLocaleOptions =
      await this.engineRef.getAvailableLocaleOptions();
    await this.refreshRegisteredWidgets();
    this.recomputeMoreMenuItems();
  }

  private async refreshRegisteredWidgets(): Promise<void> {
    const widgets = await this.engineRef.getRegisteredWidgets();
    // Apps may pass a new `widgets` array with every render, so the menus only change with what they show.
    if (JSON.stringify(widgets) !== JSON.stringify(this.registeredWidgets)) {
      this.registeredWidgets = widgets;
    }
  }

  @Listen("dblclick", { passive: false })
  onTouchStart(event: MouseEvent) {
    if (event.cancelable) {
      event.preventDefault();
    }
  }

  @Method()
  async getObjectById<T extends UpmadeBaseObject>(
    id: string,
  ): Promise<T | null> {
    return this.engineRef.getObjectById(id);
  }

  @Method()
  async addObject<T extends UpmadeBaseObject>(object: T): Promise<T | null> {
    return this.engineRef.addObject(object);
  }

  @Method()
  async addObjects<T extends UpmadeBaseObject>(objects: T[]): Promise<T[]> {
    return this.engineRef.addObjects(objects);
  }

  @Method()
  async updateObject<T extends UpmadeBaseObject>(
    object: T,
    updatedProperties: Partial<T>,
  ): Promise<T | null> {
    return this.engineRef.updateObject(object, updatedProperties);
  }

  /**
   * Adds a widget to the canvas.
   * @param widget - The widget, or its ID. It has to be one of `widgets`.
   * @param options - Its place, size, name and data. The data is merged into the widget's initial data.
   * @returns The added widget.
   * @throws An `UpmadeWidgetError` if the widget isn't registered or the data doesn't match its schema.
   */
  @Method()
  async addWidget<T extends UpmadeWidgetTypes>(
    widget: UpmadeWidgetDefinition<T> | string,
    options?: UpmadeWidgetCreateOptions<T>,
  ): Promise<UpmadeWidgetObject<T> | null> {
    return this.engineRef.addWidget(widget, options);
  }

  /**
   * Changes the data of a widget, as one undo step.
   * @param widget - The widget on the canvas, or its ID.
   * @param patch - What changes: objects are merged, other values are replaced, and `null` removes a key.
   * @throws An `UpmadeWidgetError` if the data wouldn't match the widget's schema. Nothing is changed then.
   */
  @Method()
  async updateWidget<T extends UpmadeWidgetTypes>(
    widget: UpmadeWidgetObject<T> | string,
    patch: UpmadeWidgetPatch<T["data"]>,
  ): Promise<void> {
    return this.engineRef.updateWidget(widget, patch);
  }

  /**
   * Runs one of a widget's actions. What it changes is one undo step. The widget doesn't have to be visible.
   * @param widget - The widget on the canvas, or its ID.
   * @param action - The name of the action.
   * @param input - Its input. It has to match the action's `inputSchema`.
   * @param options - A `signal` to cancel the action.
   * @returns The result of the action.
   * @throws An `UpmadeWidgetError` if the action fails. Nothing is changed then.
   */
  @Method()
  async callWidget<T extends UpmadeWidgetTypes, K extends UpmadeWidgetCallableAction<T>>(
    widget: UpmadeWidgetObject<T> | string,
    action: K,
    input: UpmadeWidgetActionInput<T, K>,
    options?: { signal?: AbortSignal },
  ): Promise<UpmadeWidgetActionOutput<T, K>> {
    return this.engineRef.callWidget(widget, action, input, options);
  }

  /**
   * Runs one of a widget's exports. Doesn't download the file.
   * @param widget - The widget on the canvas, or its ID.
   * @param format - The name of the export, such as `pdf`.
   * @returns The file, named after the widget.
   * @throws An `UpmadeWidgetError` if the export fails.
   */
  @Method()
  async exportWidget<T extends UpmadeWidgetTypes>(
    widget: UpmadeWidgetObject<T> | string,
    format: UpmadeWidgetExportFormat<T>,
  ): Promise<File> {
    return this.engineRef.exportWidget(widget, format);
  }

  @Method()
  async removeObject<T extends UpmadeBaseObject>(
    object: T,
  ): Promise<T | null> {
    return this.engineRef.removeObject(object);
  }

  @Method()
  async removeObjects<T extends UpmadeBaseObject>(objects: T[]): Promise<T[]> {
    return this.engineRef.removeObjects(objects);
  }

  @Method()
  async getSelectedObjects(): Promise<UpmadeBaseObject[]> {
    return this.engineRef.getSelectedObjects();
  }

  @Method()
  async selectObjects(objects: UpmadeBaseObject[]) {
    return this.engineRef.selectObjects(objects);
  }

  @Method()
  async selectAllObjectsInViewport() {
    return this.engineRef.selectAllObjectsInViewport();
  }

  @Method()
  async clearSelection() {
    this.engineRef.clearSelection();
  }

  @Method()
  async centerObjectInViewport(object: UpmadeBaseObject) {
    return this.engineRef.centerObjectInViewport(object);
  }

  @Method()
  async panToObject(object: UpmadeBaseObject): Promise<void> {
    return this.engineRef.panToObject(object);
  }

  @Method()
  async backToContent(): Promise<boolean> {
    return this.engineRef.backToContent();
  }

  @Method()
  async centerAllObjects(animate = true): Promise<boolean> {
    return this.engineRef.centerAllObjects(animate);
  }

  @Method()
  async centerObjects(
    objects: UpmadeBaseObject[],
    animate = true,
  ): Promise<boolean> {
    return this.engineRef.centerObjects(objects, animate);
  }

  @Method()
  async setViewport(x: number, y: number, scale: number): Promise<void> {
    return this.engineRef.setViewport(x, y, scale);
  }

  @Method()
  async panTo(x: number, y: number): Promise<void> {
    return this.engineRef.panTo(x, y);
  }

  @Method()
  async zoomTo(scale: number, worldX?: number, worldY?: number): Promise<void> {
    return this.engineRef.zoomTo(scale, worldX, worldY);
  }

  @Method()
  async zoomIn(factor: number = 1.6, duration: number = 200): Promise<void> {
    return this.engineRef.zoomIn(factor, duration);
  }

  @Method()
  async zoomOut(factor: number = 1.6, duration: number = 200): Promise<void> {
    return this.engineRef.zoomOut(factor, duration);
  }

  @Method()
  async getViewport(): Promise<UpmadeViewportState> {
    return this.engineRef.getViewport();
  }

  @Method()
  async screenToWorld(x: number, y: number): Promise<{ x: number; y: number }> {
    return this.engineRef.screenToWorld(x, y);
  }

  @Method()
  async worldToScreen(x: number, y: number): Promise<{ x: number; y: number }> {
    return this.engineRef.worldToScreen(x, y);
  }

  @Method()
  async setActiveWorkspace(id: string): Promise<void> {
    return this.engineRef.setActiveWorkspace(id);
  }

  @Method()
  async createWorkspace(
    workspace: UpmadeWorkspace,
  ): Promise<UpmadeWorkspace | null> {
    return this.engineRef.createWorkspace(workspace);
  }

  @Method()
  async updateWorkspace(workspace: UpmadeWorkspace): Promise<void> {
    return this.engineRef.updateWorkspace(workspace);
  }

  @Method()
  async deleteWorkspace(workspace: UpmadeWorkspace): Promise<void> {
    return this.engineRef.deleteWorkspace(workspace);
  }

  @Method()
  async getWorkspaces(): Promise<UpmadeWorkspace[]> {
    return this.engineRef.getWorkspaces();
  }

  @Method()
  async getActiveWorkspace(): Promise<UpmadeWorkspace> {
    return this.engineRef.getActiveWorkspace();
  }

  @Method()
  async loadSharedWorkspace(token: string): Promise<void> {
    return this.engineRef.loadSharedWorkspace(token);
  }

  @Method()
  async reinitSync(): Promise<void> {
    return this.engineRef.reinitSync();
  }

  // Not `UpmadeToolConfig`: in the generated types, that name means the component `upmade-tool-config`.
  @Method()
  async registerTool(
    toolName: string,
    toolClass: any,
    toolConfig?:
      | UpmadeTextToolConfig
      | UpmadeBrushToolConfig
      | UpmadeLineToolConfig
      | UpmadeShapeToolConfig
      | UpmadeWidgetToolConfig,
  ): Promise<UpmadeBaseTool | null> {
    return this.engineRef.registerTool(toolName, toolClass, toolConfig);
  }

  @Method()
  async setActiveTool(toolName: string): Promise<void> {
    return this.engineRef.setActiveTool(toolName);
  }

  @Method()
  async disable() {
    return this.engineRef.disable();
  }

  @Method()
  async enable() {
    return this.engineRef.enable();
  }

  @Method()
  async copy() {
    return this.engineRef.copy();
  }

  @Method()
  async cut() {
    return this.engineRef.cut();
  }

  @Method()
  async paste(x: number, y: number) {
    return this.engineRef.paste(x, y);
  }

  @Method()
  async delete() {
    return this.engineRef.delete();
  }

  @Method()
  async bringForward(object?: UpmadeBaseObject<any>) {
    return this.engineRef.bringForward(object);
  }

  @Method()
  async sendBackward(object?: UpmadeBaseObject<any>) {
    return this.engineRef.sendBackward(object);
  }

  @Method()
  async bringToFront(object?: UpmadeBaseObject<any>) {
    return this.engineRef.bringToFront(object);
  }

  @Method()
  async sendToBack(object?: UpmadeBaseObject<any>) {
    return this.engineRef.sendToBack(object);
  }

  @Method()
  async alignObjects(alignment: UpmadeAlignment) {
    return this.engineRef.alignObjects(alignment);
  }

  @Method()
  async group(objects: UpmadeBaseObject<any>[]): Promise<UpmadeGroup | null> {
    return this.engineRef.group(objects);
  }

  @Method()
  async ungroup(groups: UpmadeGroup[]): Promise<UpmadeBaseObject<any>[]> {
    return this.engineRef.ungroup(groups);
  }

  @Method()
  async undo() {
    return this.engineRef.undo();
  }

  @Method()
  async redo() {
    return this.engineRef.redo();
  }

  @Method()
  async getScreenshot(format: "png" | "svg" = "png"): Promise<string | null> {
    return this.engineRef.getScreenshot(format);
  }

  @Method()
  async exportViewportAsPng(): Promise<void> {
    return this.engineRef.exportViewportAsPng();
  }

  @Method()
  async exportViewportAsSvg(): Promise<void> {
    return this.engineRef.exportViewportAsSvg();
  }

  @Method()
  async getSelectedObjectSupportedExportFormats(): Promise<
    UpmadeObjectExportFormat[]
  > {
    return this.engineRef.getSelectedObjectSupportedExportFormats();
  }

  @Method()
  async canExportSelectedObjectAs(
    format: UpmadeObjectExportFormat,
  ): Promise<boolean> {
    return this.engineRef.canExportSelectedObjectAs(format);
  }

  @Method()
  async exportSelectedObject(format: UpmadeObjectExportFormat): Promise<void> {
    return this.engineRef.exportSelectedObject(format);
  }

  @Method()
  async exportAsJson(): Promise<string> {
    return this.engineRef.exportAsJson();
  }

  @Method()
  async importFromJson(json: string): Promise<void> {
    return this.engineRef.importFromJson(json);
  }

  @Method()
  async downloadAsJson(filename?: string): Promise<void> {
    return this.engineRef.downloadAsJson(filename);
  }

  @Method()
  async importFromFile(): Promise<void> {
    return this.engineRef.importFromFile();
  }

  @Method()
  async loadObjectsFromJson(json: string): Promise<number> {
    return this.engineRef.loadObjectsFromJson(json);
  }

  @Method()
  async getObjectsTotalCount(): Promise<number> {
    return this.engineRef.getObjectsTotalCount();
  }

  @Method()
  async getAllObjects<T extends UpmadeBaseObject>(): Promise<T[]> {
    return this.engineRef.getAllObjects();
  }

  @Method()
  async findObjects<T extends UpmadeBaseObject>(
    predicate: (obj: UpmadeBaseObject<Element>) => boolean,
  ): Promise<T[]> {
    return this.engineRef.findObjects(predicate);
  }

  @Method()
  async getObjectsInViewport(): Promise<UpmadeBaseObject[]> {
    return this.engineRef.getObjectsInViewport();
  }

  /**
   * Adds an agent and shows its cursor. Adding the same agent again does nothing. An agent belongs to
   * one editor at a time; an agent of an editor that was removed from the page moves here.
   * Call it after the editor emitted `isReady`.
   * @param agent - A `new UpmadeAgent({ name })`.
   * @returns The same agent.
   */
  @Method()
  async addAgent(agent: UpmadeAgent): Promise<UpmadeAgent> {
    return this.engineRef.addAgent(agent);
  }

  /** "Objects" switches the selection chips, "Mention" types `@` into the chat box; then the event is emitted. Other items are the app's. */
  private handleChatBoxMenuItemSelect(detail: IUpmadeMenuItemSelectEvent): void {
    // The chat box hands out the shown copy of "Objects": switch the mode, and report the item as configured.
    if (detail.item === this.renderedChatBoxMenuItemsCache?.selectionItem) {
      this.isSelectionReferenced = !this.isSelectionReferenced;
      this.configureChatChips();
      this.isSelectionReferencedChange.emit(this.isSelectionReferenced);
      this.chatBoxMenuItemSelect.emit({ ...detail, item: UPMADE_CHAT_BOX_MENU_SELECTION_ITEM });
      return;
    }
    if (detail.item === UPMADE_CHAT_BOX_MENU_MENTION_ITEM) {
      void (this.chatBoxElement as HTMLUpmadeChatBoxElement | undefined)?.startMention?.();
    }
    this.chatBoxMenuItemSelect.emit(detail);
  }

  /** Applies `chatContext` to the chips, with selection chips as switched in the "+" menu. */
  private configureChatChips(): void {
    this.appliedSelectionReferenced = this.isSelectionReferenced;
    this.chatChipsState.configure({ ...this.chatContext, fromSelection: this.isSelectionReferenced });
  }

  /**
   * The "+" menu items the chat box shows: "Objects" as a checkbox, checked while selection chips are on, "Mention"
   * only while `@` mentions are on (`chatContext.agentMentions`), and the widgets that can be inserted.
   */
  private getRenderedChatBoxMenuItems(): IUpmadeMenuItem[] {
    const items = this.chatBoxMenuItems ?? [];
    const isOn = this.isSelectionReferenced;
    const mentions = this.chatContext?.agentMentions !== false;
    const widgets = this.registeredWidgets;
    const cached = this.renderedChatBoxMenuItemsCache;
    if (cached && cached.items === items && cached.isOn === isOn && cached.mentions === mentions && cached.widgets === widgets) {
      return cached.shown;
    }
    let selectionItem: IUpmadeMenuItem | undefined;
    const shown = items
      .filter((item) => mentions || item !== UPMADE_CHAT_BOX_MENU_MENTION_ITEM)
      .flatMap((item) => {
        if (item === UPMADE_CHAT_BOX_MENU_WIDGETS_ITEM) {
          const children = this.getWidgetMenuItems();
          return children.length > 1 ? { ...item, children } : children;
        }
        if (item !== UPMADE_CHAT_BOX_MENU_SELECTION_ITEM) {
          return item;
        }
        selectionItem = { ...item, isChecked: isOn };
        return selectionItem;
      });
    this.renderedChatBoxMenuItemsCache = { items, isOn, mentions, widgets, shown, selectionItem };
    return shown;
  }

  private getWidgetMenuItems(): IUpmadeMenuItem[] {
    return this.registeredWidgets
      .filter((widget) => widget.isInsertable)
      .map((widget) => ({
        id: widget.id,
        label: widget.title,
        ...(UpmadeWidgetInfoHelper.isImage(widget.icon) ? { iconSrc: widget.icon } : { icon: widget.icon }),
        action: () => void this.insertWidget(widget),
      }));
  }

  /** Adds a widget to the middle of the board and selects it. */
  private async insertWidget({ id, size }: UpmadeWidgetInfo): Promise<void> {
    const { width, height } = await this.engineRef.getViewport();
    const center = await this.engineRef.screenToWorld(width / 2, height / 2);
    const widget = await this.engineRef.addWidget(id, {
      x: center.x - size.width / 2,
      y: center.y - size.height / 2,
    });
    if (widget) {
      await this.engineRef.selectObjects([widget]);
    }
  }

  /** The widget, if it is all that is selected. */
  private getOnlyWidget(
    objects: UpmadeBaseObject[],
  ): UpmadeWidgetObject | undefined {
    const [object] = objects;
    return objects.length === 1 && object.__class__ === "UpmadeWidgetObject"
      ? (object as UpmadeWidgetObject)
      : undefined;
  }

  private getWidgetExportItems(objects: UpmadeBaseObject[]): ContextMenuItem[] {
    const widget = this.getOnlyWidget(objects);
    return (widget?.exports ?? []).map(({ id, title }) => ({
      label: title,
      isDisabled: widget.isExporting,
      action: () => void widget.downloadExport(id),
    }));
  }

  /** Shows the agent chip for an agent, unless it shows already. */
  private setChatBoxAgent(agent: UpmadeChatBoxAgentTarget): void {
    const current = this.chatBoxAgent;
    if (current?.id !== agent.id || current.item !== agent.item || current.name !== agent.name || current.color !== agent.color) {
      this.chatBoxAgent = agent;
      this.chatBoxAgentChipChange.emit(this.getChatBoxAgentChip());
    }
  }

  /** The ID of an agent item's first agent and its chip; later agents of the item add `-2`, `-3` and so on. */
  private getChatBoxAgentChipId(item: UpmadeChatBoxAgentItem): string {
    return `upmade-chat-box-agent-${item.id}`;
  }

  /**
   * An agent item's name: its term in the current locale, its `id` for a term of the editor while the terms are not
   * there yet, or its `label` as written.
   */
  private getChatBoxAgentLabel(item: UpmadeChatBoxAgentItem): string {
    const label = item.label;
    const term = this.resolvedTerms[label as UpmadeTermKey];
    if (term !== undefined) {
      return term;
    }
    return Object.prototype.hasOwnProperty.call(EN_LOCALE.terms, label) ? item.id : label;
  }

  /** `chatBoxAgentItems` without the items whose `id` an item before them has, once per array. */
  private getChatBoxAgentItems(): UpmadeChatBoxAgentItem[] {
    const source = this.chatBoxAgentItems ?? [];
    const cached = this.chatBoxAgentItemsCache;
    if (cached?.source === source) {
      return cached.items;
    }
    const seen = new Set<string>();
    const repeated = new Set<string>();
    const items = source.filter((item) => {
      if (seen.has(item.id)) {
        repeated.add(item.id);
        return false;
      }
      seen.add(item.id);
      return true;
    });
    // One warning per set of repeated ids, not one per array: an inline array is a new one on every render.
    const repeatedKey = [...repeated].sort().join("\u0000");
    if (repeated.size > 0 && repeatedKey !== this.chatBoxAgentItemsWarnedKey) {
      console.warn(`[UpmadeEditor] \`chatBoxAgentItems\` has items with the same id; only the first of each is used: ${[...repeated].join(", ")}`);
    }
    this.chatBoxAgentItemsWarnedKey = repeatedKey;
    this.chatBoxAgentItemsCache = { source, items: repeated.size > 0 ? items : source };
    return this.chatBoxAgentItemsCache.items;
  }
  private chatBoxAgentItemsCache: { source: UpmadeChatBoxAgentItem[]; items: UpmadeChatBoxAgentItem[] } | null = null;
  /** The repeated ids last warned about, so a new array with the same ones does not warn again. */
  private chatBoxAgentItemsWarnedKey = "";

  /**
   * Puts the agents of `agents` on the board, and removes those it added that a new array left out. One run at a
   * time; an array that comes in meanwhile is applied after it.
   */
  private async reconcileAgents(): Promise<void> {
    if (!this.isEngineReady || !this.engineRef) {
      return;
    }
    if (this.isReconcilingAgents) {
      this.isAgentsReconcileQueued = true;
      return;
    }
    this.isReconcilingAgents = true;
    try {
      do {
        this.isAgentsReconcileQueued = false;
        await this.applyAgentsProp(this.agents ?? []);
      } while (this.isAgentsReconcileQueued);
    } finally {
      this.isReconcilingAgents = false;
    }
  }

  private async applyAgentsProp(agents: UpmadeAgent[]): Promise<void> {
    const wanted = new Set(agents.filter((agent) => !!agent).map((agent) => agent.id));
    const leaving = [...this.agentsPropAddedIds].filter((id) => !wanted.has(id));
    await Promise.all(
      leaving.map(async (id) => {
        this.agentsPropAddedIds.delete(id);
        try {
          await this.engineRef.removeAgent(id);
        } catch (error) {
          console.error(`[UpmadeEditor] Removing the agent "${id}" of \`agents\` failed:`, error);
        }
      }),
    );
    for (const agent of agents) {
      if (!agent) {
        continue;
      }
      try {
        if (await this.engineRef.getAgent(agent.id)) {
          continue;
        }
        await this.engineRef.addAgent(agent);
        this.agentsPropAddedIds.add(agent.id);
      } catch (error) {
        console.error(`[UpmadeEditor] Adding the agent "${agent.id}" of \`agents\` failed:`, error);
      }
    }
  }

  /** The agents of this editor on the board; a collaborator's agents run in their tab and take no prompts from here. */
  private getLocalAgents(): UpmadeAgentPresence[] {
    return this.agentPresences.filter((agent): agent is UpmadeAgentPresence => !agent.isRemote);
  }

  /**
   * What the chat box's "Add agent" offers: every agent item (`chatBoxAgentItems`). Each pick addresses
   * a new agent, so the same one can join the board more than once: named after the item, with a counter while that name
   * is taken ("Pink 2", "Pink 3"), and with an ID of its own. It joins the board as it is picked. Nothing while
   * `chatContext.agentMentions` is `false`.
   */
  private getChatAgentMentionItems(): UpmadeChatBoxAgentMentionItem[] {
    const isEnabled = this.chatContext?.agentMentions !== false;
    const agentItems = this.getChatBoxAgentItems();
    const cached = this.chatAgentMentionItemsCache;
    if (
      cached &&
      cached.isEnabled === isEnabled &&
      cached.agents === this.agentPresences &&
      cached.pending === this.pendingChatBoxAgents &&
      cached.terms === this.resolvedTerms &&
      cached.agentItems === agentItems
    ) {
      return cached.items;
    }
    let items: UpmadeChatBoxAgentMentionItem[] = [];
    if (isEnabled) {
      const taken = this.getTakenChatBoxAgentNames();
      items = agentItems.map((item) => {
        const agent = this.createNewChatBoxAgent(item, taken);
        return { id: agent.id, label: this.getChatBoxAgentLabel(item), mentionLabel: agent.label, icon: "bot" as const, color: agent.color, shape: agent.shape };
      });
    }
    this.chatAgentMentionItemsCache = { isEnabled, agents: this.agentPresences, pending: this.pendingChatBoxAgents, terms: this.resolvedTerms, agentItems, items };
    return items;
  }

  /**
   * What the chat box's `@` menu offers: what is on the board. First this editor's agents (a collaborator's run in their
   * tab and take no prompts from here), then the objects that can become chips, named and with icons as their chips
   * would be. The chat box writes a picked entry into the text as `@Name`; an agent stays only a mention there (the
   * prompts keep going to the agent they were addressed to), an object also gets its chip (`source: 'mention'`).
   * The objects are those of the board when the `@` menu opened, kept current while it is open. Nothing while
   * `chatContext.agentMentions` is `false`.
   */
  private getChatMentionItems(): UpmadeChatBoxAgentMentionItem[] {
    const isEnabled = this.chatContext?.agentMentions !== false;
    const agentItems = this.getChatBoxAgentItems();
    const cached = this.chatMentionItemsCache;
    if (
      cached &&
      cached.isEnabled === isEnabled &&
      cached.agents === this.agentPresences &&
      cached.objects === this.chatMentionObjects &&
      cached.terms === this.resolvedTerms &&
      cached.chatContext === this.chatContext &&
      cached.agentItems === agentItems
    ) {
      return cached.items;
    }
    const items: UpmadeChatBoxAgentMentionItem[] = [];
    const targets = new Map<string, UpmadeChatMentionTarget>();
    if (isEnabled) {
      const agentKeyword = this.resolvedTerms["chatBox.menu.agent"] ?? "Agents";
      for (const agent of this.getLocalAgents()) {
        if (agent.isLeaving) continue;
        const id = `${CHAT_MENTION_AGENT_PREFIX}${agent.id}`;
        items.push({ id, label: agent.name, icon: "bot", color: agent.color, shape: this.getChatBoxAgentShape(agent.id, agent.color), keywords: [agentKeyword] });
        targets.set(id, { kind: "agent", agentId: agent.id });
      }
      for (const object of this.chatMentionObjects) {
        const chip = this.createChatChip(object, "mention");
        if (!chip) {
          continue;
        }
        const id = `${CHAT_MENTION_OBJECT_PREFIX}${object.id}`;
        // Its chip, the one a mention adds, has the object's ID: closing it removes the mentions too.
        items.push({ id, label: chip.label, icon: chip.icon, chipId: object.id });
        targets.set(id, { kind: "object", object });
      }
    }
    this.chatMentionTargets = targets;
    this.chatMentionItemsCache = { isEnabled, agents: this.agentPresences, objects: this.chatMentionObjects, terms: this.resolvedTerms, chatContext: this.chatContext, agentItems, items };
    return items;
  }

  /**
   * The chat box's `@` menu opened or closed (`query` is `null` once it closed). On opening, the objects on the board are
   * read once; `handleObjectsChange` keeps them current while the menu is open.
   */
  private async handleChatMentionQueryChange(query: string | null): Promise<void> {
    const isOpen = query !== null;
    if (isOpen === this.isChatMentionOpen) {
      return;
    }
    this.isChatMentionOpen = isOpen;
    if (isOpen) {
      await this.readChatMentionObjects();
    }
  }

  /** Reads the objects on the board for the `@` menu, without the selection group and box, which are not objects of their own. */
  private async readChatMentionObjects(): Promise<void> {
    try {
      const objects = await this.engineRef.findObjects(() => true);
      if (this.isChatMentionOpen) {
        this.chatMentionObjects = objects;
      }
    } catch (error) {
      console.error("[Upmade] Reading the objects to mention failed:", error);
    }
  }

  /**
   * A mention written from the `@` menu left the chat box's text: a mentioned object's chip goes with it (only the chip
   * the mention added; a chip of its selection stays).
   */
  private handleChatMentionItemRemove(item: UpmadeChatBoxAgentMentionItem): void {
    if (item.id.startsWith(CHAT_MENTION_OBJECT_PREFIX)) {
      this.chatChipsState.removeAdded([item.id.slice(CHAT_MENTION_OBJECT_PREFIX.length)], "mention");
    }
  }

  /**
   * An entry picked in the `@` menu, which the chat box wrote into the text: an object gets a chip. An agent is only
   * mentioned; the prompts keep going to the agent they were addressed to. Also for a mention pasted back in, whose
   * object the `@` menu may not list right now: it is looked up by its ID, and gets no chip once it is gone.
   */
  private async handleChatMentionItemSelect(detail: UpmadeChatBoxAgentMentionSelectEvent): Promise<void> {
    const id = detail.item.id;
    const target = this.chatMentionTargets.get(id);
    if (target?.kind === "object") {
      this.chatChipsState.addObjects([target.object], "mention");
      return;
    }
    if (target || !id.startsWith(CHAT_MENTION_OBJECT_PREFIX)) {
      return;
    }
    let object: UpmadeBaseObject | null = null;
    try {
      object = await this.engineRef.getObjectById(id.slice(CHAT_MENTION_OBJECT_PREFIX.length));
    } catch {
      object = null;
    }
    if (object) {
      this.chatChipsState.addObjects([object], "mention");
    }
  }

  /**
   * The IDs and names a new agent must not take: those of every agent on the board, collaborators' included, and of
   * the agents picked in the chat box that have not joined the board yet.
   */
  private getTakenChatBoxAgentNames(): { ids: Set<string>; names: Set<string> } {
    const all = [...this.agentPresences.map((agent) => ({ id: agent.id, label: agent.name })), ...this.pendingChatBoxAgents];
    return { ids: new Set(all.map((agent) => agent.id)), names: new Set(all.map((agent) => agent.label)) };
  }

  /** A new agent of an agent item: named after it, with a counter while that name is taken ("Pink 2"). */
  private createNewChatBoxAgent(item: UpmadeChatBoxAgentItem, taken: { ids: Set<string>; names: Set<string> }): UpmadeChatBoxAgent {
    return {
      id: nextFreeName(this.getChatBoxAgentChipId(item), "-", taken.ids),
      label: nextFreeName(this.getChatBoxAgentLabel(item), " ", taken.names),
      color: item.color,
      shape: item.shape ?? "squircle",
    };
  }

  /**
   * The face of an agent: the shape it was picked with; else that of the agent item whose agent ID is the longest
   * start of its ID; else that of the agent item in its colour; else none (a dot).
   */
  private getChatBoxAgentShape(id: string, color: string | undefined): UpmadeAgentShape | undefined {
    const remembered = this.chatBoxAgentShapes.get(id);
    if (remembered) {
      return remembered;
    }
    const items = this.getChatBoxAgentItems();
    let byId: UpmadeChatBoxAgentItem | undefined;
    for (const item of items) {
      const prefix = this.getChatBoxAgentChipId(item);
      if (id.startsWith(prefix) && (!byId || prefix.length > this.getChatBoxAgentChipId(byId).length)) {
        byId = item;
      }
    }
    const lowerColor = color?.toLowerCase();
    const item = byId ?? (lowerColor ? items.find((entry) => String(entry.color).toLowerCase() === lowerColor) : undefined);
    return item ? (item.shape ?? "squircle") : undefined;
  }

  /** The shapes of the agents picked in the chat box, by their IDs, while they are above it. */
  private readonly chatBoxAgentShapes = new Map<string, UpmadeAgentShape>();

  /**
   * Adds an agent the user picked to the agents above the chat box right away, and addresses the prompts to it. It
   * waits there only until the engine reports it on the board (see `handleAgentMentionItemSelect`).
   */
  private addPendingChatBoxAgent(agent: UpmadeChatBoxAgent): void {
    if (agent.shape) {
      this.chatBoxAgentShapes.set(agent.id, agent.shape);
    }
    if (!this.pendingChatBoxAgents.some((pending) => pending.id === agent.id)) {
      this.pendingChatBoxAgents = [...this.pendingChatBoxAgents, agent];
    }
    this.followChatBoxAgentOrder();
    this.setChatBoxAgent({ id: agent.id, name: agent.label, color: agent.color });
  }

  /**
   * Adds an agent to the board unless it is there; one that is on its way home (being removed) stays. A new agent with a
   * shape (the one it was picked with, or that of its agent item) shows its face on its cursor label.
   */
  private async addChatBoxAgentToBoard(id: string, name: string, color?: string): Promise<UpmadeAgent | null> {
    try {
      const existing = await this.engineRef.getAgent(id);
      const shape = this.pendingChatBoxAgents.find((pending) => pending.id === id)?.shape ?? this.getChatBoxAgentShape(id, color);
      const cursorIcon = shape && color ? agentFaceMarkup(shape, color) : undefined;
      return await this.engineRef.addAgent(existing ?? new UpmadeAgent({ id, name, color, cursorIcon }));
    } catch (error) {
      console.error("[Upmade] Adding the agent of the chat box failed:", error);
      return null;
    }
  }

  /**
   * The editor's agent chip: named after its agent, an agent item in the current locale, and in its colour. Its
   * ID and `agentId` are the agent's.
   */
  private getChatBoxAgentChip(): UpmadeChatBoxChip | null {
    const agent = this.chatBoxAgent;
    if (!agent) {
      return null;
    }
    const id = agent.id;
    const label = agent.item ? this.getChatBoxAgentLabel(agent.item) : agent.name ?? id;
    const color = agent.item ? agent.item.color : agent.color;
    const cached = this.chatBoxAgentChipCache;
    if (cached?.id === id && cached.label === label && cached.color === color) {
      return cached;
    }
    this.chatBoxAgentChipCache = { id, agentId: id, label, icon: "bot", color };
    return this.chatBoxAgentChipCache;
  }

  /** The chips the chat box shows: the app's, without one of the agent's ID (the agent shows among the chat box's agents). */
  private getRenderedChatBoxChips(): UpmadeChatBoxChip[] {
    const appChips = this.chatChips;
    const agentChip = this.getChatBoxAgentChip();
    const cached = this.renderedChatBoxChipsCache;
    if (cached && cached.agentChip === agentChip && cached.appChips === appChips) {
      return cached.chips;
    }
    const chips = agentChip ? appChips.filter((chip) => chip?.id !== agentChip.id) : appChips;
    this.renderedChatBoxChipsCache = { agentChip, appChips, chips };
    return chips;
  }

  /**
   * Removes an agent: its running action is rolled back, its queued actions resolve with
   * `'agent-removed'`, and its cursor and history are dropped. The agent can be added again.
   * While the chat box shows, the cursor first flies back behind it; the promise resolves once the agent is
   * gone. `immediate: true` removes it at once.
   * @param agent - The agent or its ID.
   * @param options - `immediate`: skip the flight home.
   * @returns `false` if the agent was not added.
   */
  @Method()
  async removeAgent(agent: UpmadeAgent | string, options: { immediate?: boolean } = {}): Promise<boolean> {
    return this.engineRef.removeAgent(agent, options);
  }

  /**
   * Returns an added agent by its ID.
   * @param id - The agent's ID.
   */
  @Method()
  async getAgent(id: string): Promise<UpmadeAgent | null> {
    return this.engineRef.getAgent(id);
  }

  /** Returns the added agents. */
  @Method()
  async getAgents(): Promise<UpmadeAgent[]> {
    return this.engineRef.getAgents();
  }

  /** Returns the agents of collaborators, as shared through presence. */
  @Method()
  async getRemoteAgents(): Promise<UpmadeRemoteAgentPresence[]> {
    return this.engineRef.getRemoteAgents();
  }

  /**
   * Turns element picking on or off for an object whose content has elements, such as an iframe object.
   * While picking, the element under the pointer is highlighted, and a click emits `objectElementPick`
   * instead of reaching the content. Picking works while the object is interactive, which it is while selected.
   * @param objectId - The object ID.
   * @param enabled - Whether the object picks elements.
   * @param options - `selector` limits picking to matching elements, `color` sets the highlight color.
   */
  @Method()
  async setObjectElementPicking(
    objectId: string,
    enabled: boolean,
    options: UpmadeObjectElementPickingOptions = {},
  ): Promise<void> {
    await this.engineRef.setObjectElementPicking(objectId, enabled, options);
    // Chips can depend on whether their object is picking, see `UpmadeChatChipContext.isPicking`.
    this.chatChipsState.refresh();
  }

  /** Returns the references of the next prompt, in the order their chips are shown above the chat box. */
  @Method()
  async getChatReferences(): Promise<UpmadeChatBoxChip[]> {
    return [...this.chatChipsState.chips];
  }

  /**
   * Adds references to the next prompt, each shown as a chip above the chat box. Pass an object or its ID for a
   * reference built like those of the selection, or a chip of your own. Added references stay until the user closes
   * their chips or they are removed with `removeChatReferences()` or replaced with `setChatReferences()`.
   * Objects that don't exist or can't be referenced are skipped.
   */
  @Method()
  async addChatReferences(items: (string | UpmadeBaseObject | UpmadeChatBoxChip)[]): Promise<void> {
    const { objects, chips } = await this.resolveChatReferences(items);
    this.chatChipsState.addObjects(objects, "api");
    this.chatChipsState.addChips(chips, "api");
  }

  /**
   * Replaces the references added with `addChatReferences()` or `setChatReferences()` by `items`, which take the same
   * forms. References of the selection and of `@` mentions stay. `setChatReferences([])` removes the added ones.
   */
  @Method()
  async setChatReferences(items: (string | UpmadeBaseObject | UpmadeChatBoxChip)[]): Promise<void> {
    const { objects, chips } = await this.resolveChatReferences(items);
    this.chatChipsState.replaceAdded(objects, chips, "api");
  }

  /**
   * Removes references by ID, as if the user closed their chips: a reference of the selection stays hidden until its
   * object is selected again, and the reference of a picked element forgets that element.
   */
  @Method()
  async removeChatReferences(ids: string[]): Promise<void> {
    this.chatChipsState.remove(ids);
  }

  /**
   * Removes every reference, as if the user closed all chips: selected objects are referenced again when they are
   * selected again.
   */
  @Method()
  async clearChatReferences(): Promise<void> {
    this.chatChipsState.clear();
  }

  /** The objects (current instances, looked up by ID) and the custom chips among `items`, in order. */
  private async resolveChatReferences(items: (string | UpmadeBaseObject | UpmadeChatBoxChip)[]): Promise<{ objects: UpmadeBaseObject[]; chips: UpmadeChatBoxChip[] }> {
    const objects: UpmadeBaseObject[] = [];
    const chips: UpmadeChatBoxChip[] = [];
    for (const item of items) {
      if (typeof item !== "string" && !(item instanceof UpmadeBaseObject)) {
        chips.push(item);
        continue;
      }
      const object = await this.engineRef.getObjectById(typeof item === "string" ? item : item.id);
      if (object) {
        objects.push(object);
      }
    }
    return { objects, chips };
  }

  /**
   * Highlights elements inside an object's content, replacing its previous highlights.
   * Highlights are local: they are neither saved nor shown to collaborators.
   * @param objectId - The object ID.
   * @param highlights - `{ selector, color?, label? }` entries. Every element that matches a selector is highlighted.
   */
  @Method()
  async highlightObjectElements(
    objectId: string,
    highlights: UpmadeObjectElementHighlight[],
  ): Promise<void> {
    return this.engineRef.highlightObjectElements(objectId, highlights);
  }

  /**
   * Removes element highlights.
   * @param objectId - The object whose highlights are removed. Removes the highlights of all objects when omitted.
   */
  @Method()
  async clearObjectElementHighlights(objectId?: string): Promise<void> {
    return this.engineRef.clearObjectElementHighlights(objectId);
  }

  /**
   * Describes the elements inside an object's content that match a CSS selector, in document order.
   * The object must be mounted, which an iframe object is until it is removed, also outside the viewport.
   * @param objectId - The object ID.
   * @param selector - A CSS selector, e.g. `'button'` or `'[data-upmade-id]'`.
   * @param limit - Maximum number of elements, 1 to 500. Defaults to 100.
   * @returns The matching elements, each with a `selector` that can be used to highlight it or point an agent's cursor
   * at it with `agent.moveTo({ objectId, selector })`.
   */
  @Method()
  async queryObjectElements(
    objectId: string,
    selector: string,
    limit?: number,
  ): Promise<UpmadeObjectElementInfo[]> {
    return this.engineRef.queryObjectElements(objectId, selector, limit);
  }

  @Method()
  async hideContextMenu() {
    return this.engineRef.hideContextMenu();
  }

  @Method()
  async openContextMenu(options: { x: number; y: number; objectId?: string }) {
    return this.engineRef.openContextMenu(options);
  }

  @Method()
  async openWorkspaceManagerMenu(): Promise<void> {
    if (!this.isWorkspaceManagerVisible) {
      return;
    }

    await this.workspaceManagerRef?.open();
  }

  @Method()
  async closeWorkspaceManagerMenu(): Promise<void> {
    await this.workspaceManagerRef?.close();
  }

  @Method()
  async openMoreMenu(): Promise<void> {
    if (!this.isMoreMenuVisible) {
      return;
    }

    await this.moreMenuRef?.open();
  }

  @Method()
  async closeMoreMenu(): Promise<void> {
    await this.moreMenuRef?.close();
  }

  @Method()
  async openUserDialog(): Promise<void> {
    await this.currentUserDialogRef?.open();
  }

  @Method()
  async closeUserDialog(): Promise<void> {
    await this.currentUserDialogRef?.close();
  }

  @Method()
  async openExportDialog(): Promise<void> {
    const preview = await this.engineRef.getScreenshot("png");
    await this.exportRef?.open(preview ?? undefined);
  }

  @Method()
  async closeExportDialog(): Promise<void> {
    await this.exportRef?.close();
  }

  @Method()
  async openImportDialog(): Promise<void> {
    await this.engineRef.importFromFile();
  }

  @Method()
  async closeImportDialog(): Promise<void> {
    await this.engineRef.cancelImportFromFile();
  }

  @Method()
  async openSettingsDialog(): Promise<void> {
    await this.settingsRef?.open();
  }

  @Method()
  async closeSettingsDialog(): Promise<void> {
    await this.settingsRef?.close();
  }

  @Method()
  async openShareDialog(): Promise<void> {
    await this.shareDialogRef?.open();
  }

  @Method()
  async closeShareDialog(): Promise<void> {
    await this.shareDialogRef?.close();
  }

  @Method()
  async triggerSelectionChange() {
    return this.engineRef.triggerSelectionChange();
  }

  @Method()
  async beginSceneBootstrap(): Promise<void> {
    return this.engineRef.beginSceneBootstrap();
  }

  @Method()
  async endSceneBootstrap(): Promise<void> {
    return this.engineRef.endSceneBootstrap();
  }

  @Method()
  async getDisplayableShortcuts(): Promise<
    Omit<UpmadeShortcut, "action" | "condition">[]
  > {
    return this.engineRef.getDisplayableShortcuts();
  }

  @Method()
  async openLoginDialog(): Promise<void> {
    this.loginDialogRef?.open();
  }

  @Method()
  async closeLoginDialog(): Promise<void> {
    this.loginDialogRef?.close();
  }

  @Method()
  async setLoginLoading(provider: string | null): Promise<void> {
    this.loginDialogRef?.setLoading(provider);
  }

  /**
   * Sets the active locale (language) and re-renders the UI.
   * @param code - The locale code to activate, e.g. 'de'.
   */
  @Method()
  async setLocale(code: LocaleCode): Promise<void> {
    this.locale = code;
    await this.engineRef?.setLocale(code);
  }

  /**
   * Gets the currently active locale code.
   */
  @Method()
  async getLocale(): Promise<LocaleCode> {
    return this.engineRef ? this.engineRef.getLocale() : this.locale;
  }

  /**
   * Gets the list of available locale codes (built-in and registered).
   */
  @Method()
  async getAvailableLocales(): Promise<LocaleCode[]> {
    return this.engineRef ? this.engineRef.getAvailableLocales() : [];
  }

  /**
   * Registers additional locale definitions (with optional partial term overrides).
   * @param locales - The locale definitions to register.
   */
  @Method()
  async registerLocales(locales: UpmadeLocale[]): Promise<void> {
    await this.engineRef?.registerLocales(locales);
  }

  /**
   * Registers custom fonts for the editor runtime.
   * @param fonts - Mapping from font keys to family names or font definitions.
   * @remarks This no longer controls the text-tool config tooltip font options.
   * Configure tooltip fonts via toolbarItems[].config.availableFonts.
   */
  @Method()
  async registerFonts(fonts: UpmadeFontMap): Promise<void> {
    await this.registerCustomFonts(fonts);
  }

  /**
   * Resolves a term key to its translated string for the active locale.
   * @param key - The term key to resolve.
   * @param vars - Optional values for `{placeholder}` interpolation.
   */
  @Method()
  async t(key: UpmadeTermKey, vars?: UpmadeTermVars): Promise<string> {
    return this.engineRef ? this.engineRef.t(key, vars) : key;
  }

  /**
   * Triggers a UI notification programmatically.
   * @param notification - Notification payload. `id` and `timestamp` are optional.
   */
  @Method()
  async triggerNotification(
    notification: Omit<UpmadeNotification, "id"> &
      Partial<Pick<UpmadeNotification, "id" | "timestamp">>,
  ): Promise<void> {
    const normalizedNotification: UpmadeNotification = {
      ...notification,
      id: notification.id ?? ObjectHelper.generateUUID(),
      timestamp: notification.timestamp ?? new Date(),
    };

    this.clearNotificationDismissAnimationTimer();
    this.isNotificationDismissing = false;
    this.isNotificationHovered = false;
    this.activeNotification = normalizedNotification;
    this.scheduleNotificationDismiss();
  }

  engineRef!: HTMLUpmadeEngineElement;
  toolbarRef!: HTMLUpmadeToolbarElement;
  settingsRef!: HTMLUpmadeSettingsElement;
  exportRef!: HTMLUpmadeExportElement;
  splitButtonRef!: HTMLUpmadeSplitButtonElement;
  workspaceManagerRef!: HTMLUpmadeWorkspaceManagerElement;
  moreMenuRef!: HTMLUpmadeMoreMenuElement;
  shareDialogRef!: HTMLUpmadeShareDialogElement;
  loginDialogRef!: HTMLUpmadeLoginDialogElement;
  currentUserDialogRef!: HTMLUpmadeCurrentUserDialogElement;

  componentWillLoad() {
    this.subscribeChatSession();
    this.applyChatContext();
    this.registerCustomSvgIcons(this.customSvgIcons);
    this.recomputeMoreMenuItems();
    // Settings saved under a former name live under legacy localStorage keys.
    migrateLegacyStorageKeys();
    this.loadSettingsFromStorage();
    this.applyTheme();
  }

  componentWillRender() {
    this.registerCustomSvgIcons(this.customSvgIcons);
    // Frameworks can set `chatSession`, `chatContext` and `isSelectionReferenced` after componentWillLoad but before
    // Stencil runs @Watch handlers, so they are checked again before every render (a no-op when they are current).
    this.subscribeChatSession();
    this.applyChatContext();
  }

  private isTextToolConfig(
    config?: UpmadeToolConfig,
  ): config is UpmadeTextToolConfig {
    return (
      !!config &&
      "fontFamily" in config &&
      "size" in config &&
      "color" in config
    );
  }

  private lastToolbarItemsRef: UpmadeToolbarItem[] | null = null;
  private lastNormalizedToolbarItems: UpmadeToolbarItem[] = [];
  private lastToolsSource: UpmadeToolbarItem[] | null = null;
  private lastTools: UpmadeToolDefinition[] = [];

  private getNormalizedToolbarItems(): UpmadeToolbarItem[] {
    if (this.toolbarItems !== this.lastToolbarItemsRef) {
      this.lastToolbarItemsRef = this.toolbarItems;
      this.lastNormalizedToolbarItems = this.normalizeToolbar(
        this.toolbarItems,
      );
    }
    return this.lastNormalizedToolbarItems;
  }

  private getTools(): UpmadeToolDefinition[] {
    const normalizedToolbarItems = this.getNormalizedToolbarItems();
    if (normalizedToolbarItems !== this.lastToolsSource) {
      this.lastToolsSource = normalizedToolbarItems;
      this.lastTools = normalizedToolbarItems
        .filter((item) => item.type === "tool" && !!item.tool)
        .map((item) => ({
          name: item.name,
          tool: item.tool!,
          config: item.config,
        }));
    }
    return this.lastTools;
  }

  private normalizeToolbar(
    toolbarItems: UpmadeToolbarItem[],
  ): UpmadeToolbarItem[] {
    return toolbarItems.map((control) => {
      if (!this.isTextToolConfig(control.config)) {
        return control;
      }

      return {
        ...control,
        config: {
          ...control.config,
          availableFonts: resolveTextToolAvailableFonts(
            control.config.availableFonts,
          ),
        },
      };
    });
  }

  private recomputeMoreMenuItems(): void {
    if (this.moreMenuItems) {
      this.resolvedMoreMenuItems = this.moreMenuItems;
      return;
    }
  }

  private applyTheme(): void {
    const themeObj = this.resolveThemeObject();
    ThemeHelper.applyThemeToElement(this.host, themeObj);
  }

  private resolveThemeObject(): UpmadeTheme {
    return (
      this.themes?.find((t) => t.name === this.theme) ??
      (this.theme === "dark" ? darkTheme : lightTheme)
    );
  }

  componentDidLoad() {
    this.registerCustomFonts();
    this.listenForMobileKeyboard();
    this.setOsSpecificCssVariables();
  }

  connectedCallback() {
    this.subscribeChatSession();
  }

  disconnectedCallback() {
    this.unsubscribeChatSession();
    this.clearNotificationDismissTimer();
    this.clearNotificationDismissAnimationTimer();
  }

  async checkIsReady() {
    await customElements.whenDefined("upmade-editor");
    await customElements.whenDefined("upmade-workspace-manager");
    await customElements.whenDefined("upmade-toolbar");
    await customElements.whenDefined("upmade-engine");
    await this.waitForCustomFontsReady();

    if (
      !this.isEngineReady ||
      !this.isToolbarReady ||
      !this.isWorkspaceManagerReady ||
      !this.activeWorkspace
    ) {
      return;
    }

    this.isEditorVisible = true;

    const { id, name, isPublic, createdAt, updatedAt } = this.activeWorkspace;

    this.isReady.emit({
      host: this.host,
      activeWorkspace: {
        id,
        name,
        isPublic,
        createdAt,
        updatedAt,
      },
      syncConfig: this.syncConfig,
      assetStorageConfig: this.assetStorageConfig,
      loginConfig: this.loginConfig,
      theme: this.theme,
    });
  }

  async onEngineReady(event: CustomEvent<UpmadeEngineState>) {
    this.isEngineReady = true;
    if (!event.detail.activeWorkspace) {
      return;
    }

    this.activeWorkspace = event.detail.activeWorkspace;
    this.availableWorkspaces = event.detail.workspaces;
    this.currentIsPublic = await this.engineRef.getIsPublic();

    await this.refreshLocalizedTerms();

    const viewport = await this.engineRef.getViewport();
    this.currentZoomPercent = this.getZoomPercentFromScale(viewport.scale);

    this.loadShortcuts();
  }

  handleWorkspacesChange(event: CustomEvent<UpmadeWorkspace[]>) {
    event.stopPropagation();
    this.availableWorkspaces = event.detail;
  }

  async handleWorkspaceManagerChange(
    event: CustomEvent<UpmadeWorkspace | null>,
  ) {
    event.stopPropagation();

    const workspace = event.detail;
    this.activeWorkspace = workspace ?? undefined;

    if (!workspace) {
      return;
    }

    await this.engineRef.setActiveWorkspace(workspace.id);
  }

  handleActiveWorkspaceChange(event: CustomEvent<UpmadeWorkspace>) {
    event.stopPropagation();

    this.activeWorkspace = event.detail;

    if (!this.isEngineReady) {
      return;
    }

    const { id, name, isPublic, createdAt, updatedAt } = this.activeWorkspace;

    this.activeWorkspaceChange.emit({
      id,
      name,
      isPublic,
      createdAt,
      updatedAt,
    });
  }

  handleObjectsChange(event: CustomEvent<UpmadeBaseObject[]>) {
    event.stopPropagation();
    if (this.isChatMentionOpen) {
      void this.readChatMentionObjects();
    }
    this.objectsChange.emit(event.detail);
  }

  handleObjectsAdded(event: CustomEvent<ObjectsAddedEvent>) {
    event.stopPropagation();
    this.objectsAdded.emit(event.detail);
  }

  handleObjectsRemoved(event: CustomEvent<ObjectsRemovedEvent>) {
    event.stopPropagation();
    this.forgetChatObjects(event.detail.objects.map((object) => object.id));
    this.objectsRemoved.emit(event.detail);
  }

  /** Forgets objects that left the board: their chips go. */
  private forgetChatObjects(ids: string[]): void {
    if (ids.length === 0) {
      return;
    }
    this.chatChipsState.removeObjects(ids);
  }

  handleObjectsUpdated(event: CustomEvent<ObjectsUpdatedEvent>) {
    event.stopPropagation();
    // Undo and remote changes replace instances, and renames change chip labels: the chips follow both. This emits
    // nothing when no chip changed.
    const objects = event.detail.objects.map(({ object }) => object);
    this.chatChipsState.updateObjects(objects);
    this.objectsUpdated.emit(event.detail);
  }

  handleObjectsSelectionChange(event: CustomEvent<UpmadeBaseObject[]>) {
    event.stopPropagation();
    this.objectsSelectionChange.emit(event.detail);
    this.chatChipsState.setSelection(event.detail);
  }

  handleUndoStateChange(event: CustomEvent<UpmadeUndoState>) {
    event.stopPropagation();
    this.undoStateChange.emit(event.detail);
    this.undoState = event.detail;
  }

  async handleObjectsInViewportChange(
    event: CustomEvent<UpmadeBaseObject<Element>[]>,
  ) {
    event.stopPropagation();
    // A later event may be answered first: only the latest one sets the button.
    const request = ++this.objectsInViewportChangeRequest;
    const hasVisibleObjects = this.getContentObjects(event.detail).length > 0;
    const hasAnyObjectsAtAll =
      hasVisibleObjects || (await this.engineRef.hasObjects());
    if (request !== this.objectsInViewportChangeRequest) {
      return;
    }
    this.isBackToContentButtonVisible =
      !hasVisibleObjects && hasAnyObjectsAtAll;
  }

  handleViewportChange(event: CustomEvent<UpmadeViewportState>) {
    event.stopPropagation();
    this.currentZoomPercent = this.getZoomPercentFromScale(event.detail.scale);
    this.viewportChange.emit(event.detail);
  }

  private getZoomPercentFromScale(scale: number): number {
    if (!Number.isFinite(scale) || scale <= 0) {
      return 100;
    }
    return Math.round(scale * 100);
  }

  handleAwarenessChange(event: CustomEvent<Map<number, Record<string, any>>>) {
    event.stopPropagation();
    this.awarenessChange.emit(event.detail);
  }

  handleAgentsChange(event: CustomEvent<UpmadeAgentsChangeEvent>) {
    event.stopPropagation();
    const addressed = this.chatBoxAgent?.id;
    const wasOnBoard = !!addressed && this.agentPresences.some((agent) => agent.id === addressed);
    // The agents above the chat box as they were, to find the one after an addressed agent that leaves.
    const shownBefore = this.getChatBoxAgents();
    const previousIds = new Set(this.agentPresences.map((agent) => agent.id));
    this.agentPresences = event.detail.agents;
    // Picked agents that joined the board are on it now, no longer waiting.
    const joined = new Set(this.agentPresences.map((agent) => agent.id));
    // Agents of `agents` that left the board another way (e.g. the user removed them) are no longer the property's: one
    // put back later with `addAgent()` is the app's. Only those that were on the board and are gone: one the property just
    // added may not be reported yet.
    for (const id of [...this.agentsPropAddedIds]) {
      if (previousIds.has(id) && !joined.has(id)) {
        this.agentsPropAddedIds.delete(id);
      }
    }
    if (this.pendingChatBoxAgents.some((pending) => joined.has(pending.id))) {
      this.pendingChatBoxAgents = this.pendingChatBoxAgents.filter((pending) => !joined.has(pending.id));
    }
    this.followChatBoxAgentOrder();
    // An addressed agent that left the board, e.g. removed with its chip's remove button, is no longer addressed. One picked but
    // not reported on the board yet stays: it is joining it.
    if (wasOnBoard && !this.agentPresences.some((agent) => agent.id === addressed)) {
      // Like the remove button above the chat box: the next agent there takes over.
      const remaining = new Set(this.getChatBoxAgents().map((agent) => agent.id));
      this.selectNextChatBoxAgent(addressed, shownBefore, (id) => !remaining.has(id) || this.isChatBoxAgentLeaving(id));
    }
    // Picked agents that are gone from the board and the chat box forget their faces.
    for (const id of [...this.chatBoxAgentShapes.keys()]) {
      if (!joined.has(id) && !this.pendingChatBoxAgents.some((pending) => pending.id === id)) {
        this.chatBoxAgentShapes.delete(id);
      }
    }
    this.agentsChange.emit(event.detail);
    // A `chatBoxAgentId` of an agent that was not on the board yet may be now.
    this.applyChatBoxAgent();
  }

  private setChatBoxElement(element: HTMLElement | undefined) {
    // Set from a ref, which runs while rendering: re-render after it, and only for a different element.
    queueMicrotask(() => {
      const next = element ?? undefined;
      if (next === this.chatBoxElement) {
        return;
      }
      this.chatBoxElement = next;
      // A chat box that appears starts with `chatBoxValue` and `chatBoxAgentId`.
      this.applyChatBoxValue(next);
      if (next) {
        this.isChatBoxAgentIdPending = true;
        this.applyChatBoxAgent();
      }
    });
  }

  /**
   * Addresses the chat box's prompts to `chatBoxAgentId`, once the engine is ready, the locale's terms are there and
   * the chat box shows: a new agent of an agent item joins as when it is picked with "Add agent", unless one is there
   * already; a local agent on the board is selected. An ID that matches neither stays pending, and is tried again when
   * `chatBoxAgentItems`, `agents` or the agents on the board change. Only once per value, so that the user can let go
   * of it.
   */
  private applyChatBoxAgent(): void {
    const id = this.chatBoxAgentId;
    const hasTerms = Object.keys(this.resolvedTerms).length > 0;
    if (!this.isChatBoxAgentIdPending || !id || !this.isEngineReady || !hasTerms || !this.isChatBoxVisible) {
      return;
    }
    const item = this.getChatBoxAgentItems().find((entry) => entry.id === id);
    if (!item) {
      if (this.getLocalAgents().some((agent) => agent.id === id && !agent.isLeaving)) {
        this.isChatBoxAgentIdPending = false;
        this.messageAgent(id, { focus: false });
      }
      return;
    }
    this.isChatBoxAgentIdPending = false;
    const agentId = this.getChatBoxAgentChipId(item);
    const there = this.getChatBoxAgents().find((agent) => agent.id === agentId);
    if (there) {
      this.setChatBoxAgent({ id: there.id, name: there.label, color: there.color });
      return;
    }
    const agent = this.createNewChatBoxAgent(item, this.getTakenChatBoxAgentNames());
    this.addPendingChatBoxAgent(agent);
    void this.addChatBoxAgentToBoard(agent.id, agent.label, agent.color);
  }

  /** Puts `chatBoxValue` in the chat box, when it is set and the chat box is shown. */
  private applyChatBoxValue(element: HTMLElement | undefined) {
    if (element && typeof this.chatBoxValue === "string") {
      (element as HTMLUpmadeChatBoxElement).value = this.chatBoxValue;
    }
  }

  handleCursorLabelAction(event: CustomEvent<UpmadeCursorLabelActionEvent>) {
    event.stopPropagation();
    this.cursorLabelAction.emit(event.detail);
  }

  /** The label of an agent's cursor was clicked: the agent becomes the selected one above the chat box. */
  handleCursorLabelClick(event: CustomEvent<UpmadeCursorLabelClickEvent>) {
    event.stopPropagation();
    this.messageAgent(event.detail.agentId);
    this.cursorLabelClick.emit(event.detail);
  }

  /** Addresses the chat box's prompts to an agent on the board and focuses the input. */
  private messageAgent(agentId: string, { focus = true }: { focus?: boolean } = {}): void {
    const agent = this.getLocalAgents().find((candidate) => candidate.id === agentId);
    if (!agent || agent.isLeaving || !this.isChatBoxVisible) {
      return;
    }
    this.setChatBoxAgent({ id: agent.id, name: agent.name, color: agent.color });
    if (focus) {
      void this.getChatBox()?.setFocus();
    }
  }

  handleObjectTitlebarAction(
    event: CustomEvent<UpmadeObjectTitlebarActionEvent>,
  ) {
    event.stopPropagation();
    this.objectTitlebarAction.emit(event.detail);
  }

  handleObjectElementHover(event: CustomEvent<UpmadeObjectElementHoverEvent>) {
    event.stopPropagation();
    this.objectElementHover.emit(event.detail);
  }

  handleObjectElementClick(event: CustomEvent<UpmadeObjectElementClickEvent>) {
    event.stopPropagation();
    this.objectElementClick.emit(event.detail);
  }

  handleObjectElementPick(event: CustomEvent<UpmadeObjectElementPickEvent>) {
    event.stopPropagation();
    this.objectElementPick.emit(event.detail);
    const { objectId, element, metaKey, ctrlKey, shiftKey } = event.detail;
    this.chatChipsState.pickElement(objectId, element, metaKey || ctrlKey || shiftKey);
  }

  private readonly chatChipsState = new UpmadeChatChips({
    createChip: (object, source, element) => this.createChatChip(object, source, element),
    onChange: (event) => {
      this.chatChips = event.chips;
      this.chatReferencesChange.emit(event);
    },
  });

  /** The objects the `@` menu offers, read when it opened. */
  @State() chatMentionObjects: UpmadeBaseObject[] = [];
  /** Whether the chat box's `@` menu is open, i.e. a mention is being typed. */
  private isChatMentionOpen = false;
  /** What each entry of the `@` menu stands for, by its ID. */
  private chatMentionTargets = new Map<string, UpmadeChatMentionTarget>();
  private chatMentionItemsCache: {
    isEnabled: boolean;
    agents: (UpmadeAgentPresence | UpmadeRemoteAgentPresence)[];
    objects: UpmadeBaseObject[];
    terms: Partial<Record<UpmadeTermKey, string>>;
    chatContext: UpmadeChatContextConfig | undefined;
    agentItems: UpmadeChatBoxAgentItem[];
    items: UpmadeChatBoxAgentMentionItem[];
  } | null = null;

  private chatAgentMentionItemsCache: {
    isEnabled: boolean;
    agents: (UpmadeAgentPresence | UpmadeRemoteAgentPresence)[];
    pending: UpmadeChatBoxAgent[];
    terms: Partial<Record<UpmadeTermKey, string>>;
    agentItems: UpmadeChatBoxAgentItem[];
    items: UpmadeChatBoxAgentMentionItem[];
  } | null = null;

  private getChatBox(): HTMLUpmadeChatBoxElement | undefined {
    const element = this.chatBoxElement as HTMLUpmadeChatBoxElement | undefined;
    return typeof element?.setFocus === "function" ? element : undefined;
  }

  /**
   * An agent picked with "Add agent" joins the board right away, named after its entry, e.g. "Pink 2": its cursor
   * appears behind its chip, and it counts among the agents on the board (e.g. in the `@` menu and `agentsChange`). It is
   * shown selected above the chat box at once, and the chat box's prompts are addressed to it.
   */
  private handleAgentMentionItemSelect(detail: UpmadeChatBoxAgentMentionSelectEvent): void {
    const { item } = detail;
    const label = item.mentionLabel ?? item.label;
    this.addPendingChatBoxAgent({ id: item.id, label, color: item.color, shape: item.shape });
    void this.addChatBoxAgentToBoard(item.id, label, item.color);
  }

  /** Builds a chip with the default title, type icon and element name, then applies `chatContext.chip`. */
  private createChatChip(
    object: UpmadeBaseObject,
    source: UpmadeChatChipSource,
    element?: UpmadeObjectElementInfo,
  ): UpmadeChatBoxChip | null {
    if (!isObjectReferenceable(this.objectConfig, object, (_, error) => this.warnChatChipOnce("isReferenceable", error))) {
      return null;
    }
    const title = resolveObjectTitle(
      object,
      this.objectTitlebar?.title,
      (key) => this.resolvedTerms[key] ?? EN_LOCALE.terms[key] ?? key,
      (error) => this.warnChatChipOnce("title", error),
    );
    const chip: UpmadeChatBoxChip = {
      id: object.id,
      label: title,
      detail: element ? (element.upmadeId ?? element.tagName) : undefined,
      icon: UPMADE_OBJECT_TYPE_ICONS[object.__class__],
    };
    const resolver = this.chatContext?.chip;
    if (!resolver) {
      return chip;
    }
    try {
      const isPicking = ObjectHelper.isUpmadeElementAwareObject(object) && object.isElementPicking;
      const appearance = resolver({ object, element, source, title, isPicking });
      return appearance === null ? null : { ...chip, ...appearance };
    } catch (error) {
      this.warnChatChipOnce("chip", error);
      return chip;
    }
  }

  private readonly warnedChatChipKeys = new Set<string>();

  private warnChatChipOnce(key: string, error: unknown): void {
    if (!this.warnedChatChipKeys.has(key)) {
      this.warnedChatChipKeys.add(key);
      console.warn(`[UpmadeEditor] Creating a chat box chip failed in \`${key}\`; using its default:`, error);
    }
  }

  /**
   * The bound `chatSession` and its `forAgent()` sessions (e.g. the agent chip's), each with its unsubscribe: the chat
   * box shows their progress and its stop button stops them.
   */
  private chatSessionSubscription: { root: UpmadeChatSession; sessions: Map<UpmadeChatSession, () => void>; unsubscribe: () => void } | null = null;

  /** Sessions whose `chatSession` was replaced while they ran a prompt, until they have finished it. */
  private readonly replacedChatSessions = new Set<UpmadeChatSession>();

  /**
   * Prompts that wait for a replaced session to finish, by the ID of the agent that will work on them, or `null` for
   * the user. Each has its own token, so that a stopped one is told apart from the next.
   */
  private readonly waitingChatPrompts = new Map<string | null, symbol>();

  private getBoundChatSession(): UpmadeChatSession | null {
    return isUpmadeChatSession(this.chatSession) ? this.chatSession : null;
  }

  /** Follows the bound `chatSession` and its agent sessions (a no-op when it already does). */
  private subscribeChatSession(): void {
    const root = this.getBoundChatSession();
    if ((this.chatSessionSubscription?.root ?? null) === root) {
      return;
    }
    for (const session of this.getFollowedChatSessions()) {
      if (session.running) {
        this.replacedChatSessions.add(session);
        void session.whenIdle().then(() => this.replacedChatSessions.delete(session));
      }
    }
    this.unsubscribeChatSession();
    if (root) {
      const sessions = new Map<UpmadeChatSession, () => void>();
      const subscription = { root, sessions, unsubscribe: () => {} };
      this.chatSessionSubscription = subscription;
      const followAgentSessions = () => {
        const current = new Set<UpmadeChatSession>(root.agentSessions ?? []);
        // Drop sessions that were replaced (by one for a new instance of their agent).
        sessions.forEach((unsubscribe, session) => {
          if (session !== root && !current.has(session)) {
            unsubscribe();
            sessions.delete(session);
          }
        });
        current.forEach((session) => this.followChatSession(session));
      };
      this.followChatSession(root);
      followAgentSessions();
      subscription.unsubscribe = root.on("agent-session", () => {
        followAgentSessions();
        this.updateChatSessionRunning();
      });
    }
    this.updateChatSessionRunning();
  }

  /** Adds a session to the followed ones (e.g. a `forAgent()` session from another bundle copy, which emits no `'agent-session'`). */
  private followChatSession(session: UpmadeChatSession): void {
    const sessions = this.chatSessionSubscription?.sessions;
    if (sessions && !sessions.has(session)) {
      sessions.set(session, session.on("change", () => this.updateChatSessionRunning()));
    }
  }

  private unsubscribeChatSession(): void {
    const subscription = this.chatSessionSubscription;
    this.chatSessionSubscription = null;
    if (subscription) {
      subscription.unsubscribe();
      subscription.sessions.forEach((unsubscribe) => unsubscribe());
    }
  }

  /** The sessions the chat box follows: the bound `chatSession` and its agent sessions. */
  private getFollowedChatSessions(): UpmadeChatSession[] {
    return this.chatSessionSubscription ? Array.from(this.chatSessionSubscription.sessions.keys()) : [];
  }

  private updateChatSessionRunning(): void {
    const sessions = this.getFollowedChatSessions();
    this.isChatSessionRunning = this.startingChatBoxAgentIds.size > 0 || this.waitingChatPrompts.size > 0 || sessions.some((session) => session.running);
    const root = this.chatSessionSubscription?.root;
    this.isUserChatSessionRunning = !!root?.running || this.waitingChatPrompts.has(null) || this.waitingChatPrompts.has(root?.agent?.id ?? null);
    const running = new Set(this.startingChatBoxAgentIds);
    for (const session of sessions) {
      if (session.running && session.agent) {
        running.add(session.agent.id);
      }
    }
    for (const agentId of this.waitingChatPrompts.keys()) {
      if (agentId) {
        running.add(agentId);
      }
    }
    const ids = [...running];
    if (ids.length !== this.runningChatAgentIds.length || ids.some((id) => !this.runningChatAgentIds.includes(id))) {
      this.runningChatAgentIds = ids;
    }
  }

  private handleChatSubmit(text: string): void {
    const event = this.chatSubmit.emit(text);
    // Also after a prevented submit: the prompt was sent, just not by the editor.
    const chips = this.chatChipsState.chips;
    this.chatChipsState.clearSources(this.chatContext?.clearOnSubmit ?? []);
    if (event?.defaultPrevented) {
      return;
    }
    const agentChip = this.getChatBoxAgentChip();
    if (agentChip) {
      // The agent stays addressed for the next prompts.
      void this.sendAsChatBoxAgent(agentChip, text, chips);
      return;
    }
    const session = this.getBoundChatSession();
    if (session) {
      this.sendToChatSession(session, text, chips);
    }
  }

  /**
   * A prompt sent with the agent chip: the agent joins the board (it flies out of the chat box) unless it is there,
   * then, with a `chatSession`, the prompt runs as that agent in its own conversation (`forAgent`).
   */
  private async sendAsChatBoxAgent(chip: UpmadeChatBoxChip, text: string, chips: UpmadeChatBoxChip[]): Promise<void> {
    const id = chip.agentId ?? chip.id;
    // Working from now on, also while it joins the board: the chat box takes no second prompt for it meanwhile.
    this.startingChatBoxAgentIds.add(id);
    this.updateChatSessionRunning();
    try {
      // Added again even when it is there: an agent on its way home (being removed) then stays.
      const agent = await this.addChatBoxAgentToBoard(id, chip.label, chip.color);
      const root = this.getBoundChatSession();
      if (agent && root) {
        this.sendToChatSession(root.forAgent(agent), text, chips);
      }
    } finally {
      this.startingChatBoxAgentIds.delete(id);
      this.updateChatSessionRunning();
    }
  }

  /** Sends a prompt with the chips it was submitted with; the chat box follows the session's progress. */
  private sendToChatSession(session: UpmadeChatSession, text: string, chips: UpmadeChatBoxChip[]): void {
    this.followChatSession(session);
    // A replaced session finishes its prompt first. Until then, one that works as the same agent (or as the user, like
    // it) takes no prompt, so this one waits.
    const blocking = Array.from(this.replacedChatSessions).filter(
      (replaced) => replaced !== session && replaced.running && (replaced.agent ?? null) === (session.agent ?? null),
    );
    if (blocking.length) {
      const agent = session === this.getBoundChatSession() ? null : session.agent;
      const key = session.agent?.id ?? null;
      const token = Symbol();
      this.waitingChatPrompts.set(key, token);
      void Promise.all(blocking.map((replaced) => replaced.whenIdle())).then(() => {
        // Stopped meanwhile.
        if (this.waitingChatPrompts.get(key) !== token) {
          return;
        }
        this.waitingChatPrompts.delete(key);
        // The session can have been replaced again meanwhile: the prompt goes to the one bound now.
        const root = this.getBoundChatSession();
        if (root) {
          this.sendToChatSession(agent ? root.forAgent(agent) : root, text, chips);
        }
        this.updateChatSessionRunning();
      });
    } else {
      void session.send({ text, chips });
    }
    this.updateChatSessionRunning();
  }

  /** Stops the response the chat box shows: the addressed agent's, or without one the bound session's own. */
  private handleChatStop(): void {
    this.chatStop.emit();
    const addressed = this.getChatBoxAgentChip();
    const agentId = addressed ? (addressed.agentId ?? addressed.id) : null;
    this.waitingChatPrompts.delete(agentId);
    if (!agentId) {
      this.waitingChatPrompts.delete(this.chatSessionSubscription?.root.agent?.id ?? null);
    }
    this.getFollowedChatSessions()
      .filter((session) => (agentId ? session.agent?.id === agentId : session === this.chatSessionSubscription?.root))
      .forEach((session) => session.stop());
    this.updateChatSessionRunning();
  }

  /**
   * Whether the chat box shows its progress and a stop button, and takes no prompt: while the agent it addresses works,
   * or without one while the bound session's own prompt runs. Other agents may work meanwhile; switching to an idle one
   * sends to it right away.
   */
  private isChatBoxBusy(): boolean {
    if (this.isChatBoxLoading) {
      return true;
    }
    const addressed = this.getChatBoxAgentChip();
    if (addressed) {
      return this.runningChatAgentIds.includes(addressed.agentId ?? addressed.id);
    }
    return this.isUserChatSessionRunning;
  }

  handleChatChipRemove(event: CustomEvent<UpmadeChatBoxChip>) {
    event.stopPropagation();
    if (!this.chatReferenceRemove.emit(event.detail)?.defaultPrevented) {
      this.chatChipsState.remove([event.detail.id]);
    }
  }

  /**
   * The agents the chat box shows above itself, in the order they came: this editor's agents on the board and the
   * agents picked in the chat box that the engine has not reported on it yet. An agent keeps its place when it does.
   */
  private getChatBoxAgents(): UpmadeChatBoxAgent[] {
    const cached = this.chatBoxAgentsCache;
    const agentItems = this.getChatBoxAgentItems();
    if (cached && cached.agents === this.agentPresences && cached.pending === this.pendingChatBoxAgents && cached.order === this.chatBoxAgentOrder && cached.agentItems === agentItems) {
      return cached.items;
    }
    const byId = new Map<string, UpmadeChatBoxAgent>();
    for (const pending of this.pendingChatBoxAgents) {
      byId.set(pending.id, pending);
    }
    for (const agent of this.getLocalAgents()) {
      // A pending agent that joined keeps the shape it was picked with.
      const shape = byId.get(agent.id)?.shape ?? this.getChatBoxAgentShape(agent.id, agent.color);
      byId.set(agent.id, { id: agent.id, label: agent.name, color: agent.color, shape, ...(agent.isLeaving ? { isLeaving: true } : {}) });
    }
    const items = this.chatBoxAgentOrder.map((id) => byId.get(id)).filter((item): item is UpmadeChatBoxAgent => !!item);
    this.chatBoxAgentsCache = { agents: this.agentPresences, pending: this.pendingChatBoxAgents, order: this.chatBoxAgentOrder, agentItems, items };
    return items;
  }

  /**
   * Follows the order of the agents above the chat box: an agent picked in the chat box, or one that reached the board
   * otherwise, goes last; one no longer on the board nor waiting goes. The others keep their places.
   */
  private followChatBoxAgentOrder(): void {
    const current = new Set([...this.pendingChatBoxAgents.map((agent) => agent.id), ...this.getLocalAgents().map((agent) => agent.id)]);
    const kept = this.chatBoxAgentOrder.filter((id) => current.has(id));
    const added = [...current].filter((id) => !kept.includes(id));
    if (added.length > 0 || kept.length !== this.chatBoxAgentOrder.length) {
      this.chatBoxAgentOrder = [...kept, ...added];
    }
  }

  /**
   * An agent clicked above the chat box: the prompts go to it, or, when it was selected already, no longer do. `null`
   * (Backspace in the empty input) lets go of the selected agent, which stays on the board.
   */
  private handleChatBoxAgentSelect(agent: UpmadeChatBoxAgent | null): void {
    const current = this.getChatBoxAgentChip();
    if (!agent || (current?.agentId ?? current?.id) === agent.id) {
      if (current) {
        this.clearChatBoxAgentChip();
      }
      return;
    }
    this.setChatBoxAgent({ id: agent.id, name: agent.label, color: agent.color });
  }

  /**
   * An agent's remove button above the chat box: the agent leaves the board and is no longer addressed. A cursor out
   * on the board flies back behind the chip first, which stays as it is (selected, if it was) until it lands; a parked
   * one goes at once. One that is not reported on the board yet just goes from the chat box.
   */
  private handleChatBoxAgentRemove(agent: UpmadeChatBoxAgent): void {
    const current = this.getChatBoxAgentChip();
    const isOnBoard = this.getLocalAgents().some((candidate) => candidate.id === agent.id);
    // One on the board stays selected while its cursor flies back behind its chip; the next one takes over once it is
    // gone (see `handleAgentsChange`).
    if (!isOnBoard && (current?.agentId ?? current?.id) === agent.id) {
      this.selectNextChatBoxAgent(agent.id, this.getChatBoxAgents(), (id) => id === agent.id || this.isChatBoxAgentLeaving(id));
    }
    if (this.pendingChatBoxAgents.some((pending) => pending.id === agent.id)) {
      this.pendingChatBoxAgents = this.pendingChatBoxAgents.filter((pending) => pending.id !== agent.id);
      this.followChatBoxAgentOrder();
    }
    if (isOnBoard) {
      void this.engineRef.removeAgent(agent.id);
    }
  }

  /** Whether an agent above the chat box was removed and its cursor is still flying back to its chip. */
  private isChatBoxAgentLeaving(id: string): boolean {
    return this.getLocalAgents().some((agent) => agent.id === id && agent.isLeaving);
  }

  /**
   * The selected agent is going: the one after it above the chat box takes over, or the one before it when it was the
   * last; with no other agent, none is selected.
   */
  private selectNextChatBoxAgent(goingId: string, agents: UpmadeChatBoxAgent[], isLeft: (id: string) => boolean = (id) => id === goingId): void {
    const index = agents.findIndex((agent) => agent.id === goingId);
    const after = agents.slice(index + 1).find((agent) => !isLeft(agent.id));
    const before = agents.slice(0, Math.max(0, index)).reverse().find((agent) => !isLeft(agent.id));
    const next = after ?? before;
    if (next) {
      this.setChatBoxAgent({ id: next.id, name: next.label, color: next.color });
    } else {
      this.clearChatBoxAgentChip();
    }
  }

  /** Agents picked in the chat box that the engine has not reported on the board yet, while they join it. */
  @State() pendingChatBoxAgents: UpmadeChatBoxAgent[] = [];

  /** IDs of the agents above the chat box, in the order they came, so an agent keeps its place when it joins the board. */
  @State() chatBoxAgentOrder: string[] = [];

  private chatBoxAgentsCache: {
    agents: (UpmadeAgentPresence | UpmadeRemoteAgentPresence)[];
    pending: UpmadeChatBoxAgent[];
    order: string[];
    agentItems: UpmadeChatBoxAgentItem[];
    items: UpmadeChatBoxAgent[];
  } | null = null;

  private clearChatBoxAgentChip(): void {
    this.chatBoxAgent = null;
    this.chatBoxAgentChipChange.emit(null);
  }

  handleNotificationsChange(event: CustomEvent<UpmadeNotification>) {
    event.stopPropagation();
    this.clearNotificationDismissAnimationTimer();
    this.isNotificationDismissing = false;
    this.isNotificationHovered = false;
    this.activeNotification = event.detail;
    this.scheduleNotificationDismiss();
  }

  handleObjectTitlebarMenuStateChange(
    event: CustomEvent<UpmadeObjectTitlebarMenuState>,
  ) {
    event.stopPropagation();
    this.objectTitlebarMenuState = event.detail.isVisible
      ? event.detail
      : undefined;
  }

  handleContextMenuStateChange(event: CustomEvent<UpmadeContextMenuState>) {
    event.stopPropagation();
    this.contextMenuState = event.detail.isVisible ? event.detail : undefined;
  }

  private handleContextMenuActionSelected(
    event: CustomEvent<ContextMenuItem>,
  ): void {
    const contextMenuState = this.contextMenuState;
    if (!contextMenuState || !event.detail.action) {
      void this.hideContextMenu();
      return;
    }

    event.detail.action(
      {
        x: contextMenuState.worldPosition.x,
        y: contextMenuState.worldPosition.y,
      },
      contextMenuState.objects,
    );

    void this.hideContextMenu();
  }

  handleNotificationHoverChange(event: CustomEvent<boolean>) {
    event.stopPropagation();
    this.isNotificationHovered = event.detail;

    if (this.isNotificationHovered) {
      this.clearNotificationDismissTimer();
      return;
    }

    if (this.activeNotification && !this.isNotificationDismissing) {
      this.scheduleNotificationDismiss();
    }
  }

  private scheduleNotificationDismiss(): void {
    this.clearNotificationDismissTimer();
    this.notificationDismissTimeout = setTimeout(() => {
      this.dismissNotification();
    }, this.notificationDisplayDurationMs);
  }

  private clearNotificationDismissTimer(): void {
    if (this.notificationDismissTimeout) {
      clearTimeout(this.notificationDismissTimeout);
      this.notificationDismissTimeout = undefined;
    }
  }

  private clearNotificationDismissAnimationTimer(): void {
    if (this.notificationDismissAnimationTimeout) {
      clearTimeout(this.notificationDismissAnimationTimeout);
      this.notificationDismissAnimationTimeout = undefined;
    }
  }

  private dismissNotification = (): void => {
    this.clearNotificationDismissTimer();
    this.isNotificationHovered = false;

    if (!this.activeNotification || this.isNotificationDismissing) {
      return;
    }

    this.isNotificationDismissing = true;
    this.clearNotificationDismissAnimationTimer();
    this.notificationDismissAnimationTimeout = setTimeout(() => {
      this.activeNotification = undefined;
      this.isNotificationDismissing = false;
      this.notificationDismissAnimationTimeout = undefined;
    }, this.notificationDismissAnimationDurationMs);
  };

  handleSettingsChange(event: CustomEvent<UpmadeSettingsConfig>) {
    this.scaleMin = event.detail.scaleMin;
    this.scaleMax = event.detail.scaleMax;
    this.lockDrawingScale = event.detail.lockDrawingScale;
    this.theme = event.detail.theme;
    if (
      typeof event.detail.locale === "string" &&
      event.detail.locale !== this.locale
    ) {
      this.locale = event.detail.locale;
      this.localeChange.emit(event.detail.locale);
    }
    this.viewportBoundaryLeft = event.detail.viewportBoundaryLeft ?? -Infinity;
    this.viewportBoundaryRight = event.detail.viewportBoundaryRight ?? Infinity;
    this.viewportBoundaryTop = event.detail.viewportBoundaryTop ?? -Infinity;
    this.viewportBoundaryBottom =
      event.detail.viewportBoundaryBottom ?? Infinity;
    this.debugInfo = event.detail.debugInfo;

    if (this.engineRef) {
      this.engineRef.saveSettings(event.detail);
    }

    this.themeChange.emit(event.detail.theme);
  }

  private handleToggleIsPublic = async (
    event: CustomEvent<boolean>,
  ): Promise<void> => {
    const isPublic = event.detail;
    const activeWorkspace = await this.engineRef.getActiveWorkspace();
    activeWorkspace.isPublic = isPublic;
    await this.engineRef.updateWorkspace(activeWorkspace);
    this.activeWorkspace = activeWorkspace.clone();
    this.isPublicChange.emit({ isPublic, workspaceId: activeWorkspace.id });
  };

  /**
   * Updates the currentIsPublic state from the active workspace and emits the isPublicChange event.
   */
  private updateCurrentIsPublic(): void {
    const isPublic = this.activeWorkspace?.isPublic ?? false;
    const workspaceId = this.activeWorkspace?.id;
    this.currentIsPublic = isPublic;

    if (!workspaceId) {
      return;
    }

    this.isPublicChange.emit({ isPublic, workspaceId });
  }

  private handleProviderLogin = (event: CustomEvent<LoginEvent>): void => {
    this.login.emit(event.detail);
  };

  private handleCurrentUserLogout = (): void => {
    this.logout.emit();
  };

  private get isLoggedIn(): boolean {
    return !!this.user && !this.user.isGuest;
  }

  private canExportObjectsAs(
    objects: UpmadeBaseObject[],
    format: UpmadeObjectExportFormat,
  ): boolean {
    if (!objects || objects.length !== 1) {
      return false;
    }

    const [selected] = objects;
    if (!ObjectHelper.isUpmadeExportable(selected)) {
      return false;
    }

    return selected.getSupportedExportFormats().includes(format);
  }

  private canExportObjects(objects: UpmadeBaseObject[]): boolean {
    return (
      this.canExportObjectsAs(objects, "png") ||
      this.canExportObjectsAs(objects, "svg")
    );
  }

  private getPreferredExportFormat(
    objects: UpmadeBaseObject[],
  ): UpmadeObjectExportFormat | null {
    if (this.canExportObjectsAs(objects, "png")) {
      return "png";
    }

    if (this.canExportObjectsAs(objects, "svg")) {
      return "svg";
    }

    return null;
  }

  private getSettingsStorageKey(): string {
    return this.editorId
      ? `upmade-settings-${this.editorId}`
      : "upmade-settings";
  }

  private loadSettingsFromStorage(): void {
    const stored = localStorage.getItem(this.getSettingsStorageKey());
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as Partial<UpmadeSettingsConfig>;
        if (typeof parsed.scaleMin === "number") {
          this.scaleMin = parsed.scaleMin;
        }
        if (typeof parsed.scaleMax === "number") {
          this.scaleMax = parsed.scaleMax;
        }
        if (typeof parsed.lockDrawingScale === "boolean") {
          this.lockDrawingScale = parsed.lockDrawingScale;
        }
        if (typeof parsed.theme === "string") {
          this.theme = parsed.theme;
        }
        if (typeof parsed.locale === "string") {
          this.locale = parsed.locale;
        }
        if (typeof parsed.viewportBoundaryLeft === "number") {
          this.viewportBoundaryLeft = parsed.viewportBoundaryLeft;
        }
        if (typeof parsed.viewportBoundaryRight === "number") {
          this.viewportBoundaryRight = parsed.viewportBoundaryRight;
        }
        if (typeof parsed.viewportBoundaryTop === "number") {
          this.viewportBoundaryTop = parsed.viewportBoundaryTop;
        }
        if (typeof parsed.viewportBoundaryBottom === "number") {
          this.viewportBoundaryBottom = parsed.viewportBoundaryBottom;
        }
        if (parsed.debugInfo) {
          this.debugInfo = { ...this.debugInfo, ...parsed.debugInfo };
        }
      } catch {
        // Invalid JSON, use prop defaults
      }
    }
  }

  private async loadShortcuts(): Promise<void> {
    this.shortcuts = await this.engineRef.getDisplayableShortcuts();
  }

  private get currentSettingsConfig(): UpmadeSettingsConfig {
    return {
      scaleMin: this.scaleMin,
      scaleMax: this.scaleMax,
      lockDrawingScale: this.lockDrawingScale,
      theme: this.theme,
      locale: this.locale,
      viewportBoundaryLeft: this.viewportBoundaryLeft,
      viewportBoundaryRight: this.viewportBoundaryRight,
      viewportBoundaryTop: this.viewportBoundaryTop,
      viewportBoundaryBottom: this.viewportBoundaryBottom,
      debugInfo: this.debugInfo,
    };
  }

  private getContentObjects(
    objects: UpmadeBaseObject<Element>[],
  ): UpmadeBaseObject<Element>[] {
    return objects.filter(
      (obj) =>
        !(obj instanceof UpmadeSelectionGroup) &&
        !(obj instanceof UpmadeSelectionBox),
    );
  }

  private lastCustomSvgIcons?: UpmadeSvgIconMap;

  private registerCustomSvgIcons(icons: UpmadeSvgIconMap | undefined) {
    if (icons === this.lastCustomSvgIcons) {
      return;
    }
    this.lastCustomSvgIcons = icons;
    UpmadeIconRegistry.registerIcons(icons ?? {});
  }

  private async registerCustomFonts(
    fonts: UpmadeFontMap = this.customFonts,
  ): Promise<void> {
    UpmadeFontRegistry.registerFonts(fonts);

    const currentVersion = ++this.customFontsLoadVersion;
    const loadPromise = UpmadeFontRegistry.waitForFonts(fonts);
    this.customFontsReady = loadPromise;

    await loadPromise;

    if (currentVersion !== this.customFontsLoadVersion) {
      await this.waitForCustomFontsReady();
    }
  }

  private async waitForCustomFontsReady(): Promise<void> {
    while (true) {
      const version = this.customFontsLoadVersion;
      await this.customFontsReady;

      if (version === this.customFontsLoadVersion) {
        return;
      }
    }
  }

  private listenForMobileKeyboard() {
    UpmadeKeyboardHelper.onKeyboardVisibleChanged((isOpen) => {
      this.isVirtualKeyboardOpen = isOpen;
    });
  }

  private setOsSpecificCssVariables() {
    const os = UpmadeDevicesHelper.detectOS();

    switch (os) {
      case "iOS":
        // iOS specific adjustments
        this.host.style.setProperty(
          "--upmade-editor-top-left-buttons-top",
          "14px",
        );
        this.host.style.setProperty(
          "--upmade-editor-top-left-buttons-left",
          "14px",
        );
        this.host.style.setProperty("--upmade-editor-toolbar-bottom", "14px");
        this.host.style.setProperty(
          "--upmade-editor-toolbar-transition",
          "cubic-bezier(0.25, 0.1, 0.25, 1.0)",
        );
        this.host.style.setProperty(
          "--upmade-editor-toolbar-transform",
          "translateY(200%)",
        );
        this.host.style.setProperty(
          "--upmade-editor-toolbar-transition-duration",
          "0.25s",
        );
        break;

      case "Android":
        // Android specific adjustments
        this.host.style.setProperty(
          "--upmade-editor-top-left-buttons-top",
          "14px",
        );
        this.host.style.setProperty(
          "--upmade-editor-top-left-buttons-left",
          "14px",
        );
        this.host.style.setProperty("--upmade-editor-toolbar-bottom", "24px");
        this.host.style.setProperty(
          "--upmade-editor-toolbar-transition",
          "cubic-bezier(0.25, 0.1, 0.25, 1.0)",
        );
        this.host.style.setProperty(
          "--upmade-editor-toolbar-transform",
          "translateY(200%)",
        );
        this.host.style.setProperty(
          "--upmade-editor-toolbar-transition-duration",
          "0.25s",
        );
        break;

      default:
        // Default for Windows/Linux
        this.host.style.setProperty(
          "--upmade-editor-top-left-buttons-top",
          "14px",
        );
        this.host.style.setProperty(
          "--upmade-editor-top-left-buttons-left",
          "14px",
        );
        this.host.style.setProperty("--upmade-editor-toolbar-bottom", "14px");
        break;
    }
  }

  render() {
    const isLoggedIn = this.isLoggedIn;
    const shouldShowCurrentUser = isLoggedIn;
    const shouldShowLoginButton =
      this.isReady && !!this.loginConfig && !isLoggedIn;
    const normalizedToolbarItems = this.getNormalizedToolbarItems();
    const tools = this.getTools();

    return (
      <Host>
        <div
          class="editor-content"
          style={{
            opacity: this.isEditorVisible ? "1" : "0",
            visibility: this.isEditorVisible ? "visible" : "hidden",
            transition: "opacity 0.2s ease-in-out, visibility 0.2s ease-in-out",
          }}
        >
          <div class="top-left-buttons">
            <upmade-workspace-manager
              ref={(el) => {
                if (el) {
                  this.workspaceManagerRef = el;
                }
              }}
              visible={this.isWorkspaceManagerVisible}
              workspaces={this.availableWorkspaces}
              activeWorkspace={this.activeWorkspace}
              terms={this.resolvedTerms}
              onWorkspaceChange={(event) =>
                this.handleWorkspaceManagerChange(event)
              }
              onIsWorkspaceManagerReady={() =>
                (this.isWorkspaceManagerReady = true)
              }
            ></upmade-workspace-manager>

            <upmade-back-to-content
              visible={this.isBackToContentButtonVisible}
              text={
                this.resolvedTerms["backToContent.label"] ?? "Back to content"
              }
              onBackToContent={() => this.backToContent()}
            ></upmade-back-to-content>
          </div>

          {this.activeNotification && (
            <div class="top-center-notification-layer" role="presentation">
              <div
                class={{
                  "top-center-notification-container": true,
                  "is-dismissing": this.isNotificationDismissing,
                }}
                role="presentation"
              >
                <upmade-notification-card
                  notification={this.activeNotification}
                  locale={this.locale}
                  terms={this.resolvedTerms}
                  onDismiss={this.dismissNotification}
                  onHoverChange={(event) =>
                    this.handleNotificationHoverChange(event)
                  }
                ></upmade-notification-card>
              </div>
            </div>
          )}

          {this.contextMenuState && this.contextMenuState.items.length > 0 && (
            <upmade-context-menu
              class="context-menu"
              items={this.contextMenuState.items}
              objects={this.contextMenuState.objects}
              style={{
                position: "absolute",
                left: `${this.contextMenuState.position.x}px`,
                top: `${this.contextMenuState.position.y}px`,
                zIndex: "10002",
              }}
              onActionSelected={(event) =>
                this.handleContextMenuActionSelected(event)
              }
              onClose={() => this.hideContextMenu()}
            ></upmade-context-menu>
          )}

          {/* Titlebar menus are tracked by the engine and rendered here, anchored to their menu button.
              The portal moves itself to the body and removes itself when it closes, so it gets a
              wrapper of its own: siblings rendered later must never be inserted relative to it. */}
          <div class="object-titlebar-menu-host">
            <upmade-portal
              anchor={this.objectTitlebarMenuState?.anchor ?? null}
              offsetY={4}
              onClose={() => void this.engineRef?.closeObjectTitlebarMenu()}
            >
              <upmade-titlebar-menu
                items={this.objectTitlebarMenuState?.items ?? []}
                onMenuItemSelect={(event) =>
                  void this.engineRef?.selectObjectTitlebarMenuItem(
                    event.detail,
                  )
                }
              ></upmade-titlebar-menu>
            </upmade-portal>
          </div>

          <upmade-engine
            ref={(el) => {
              if (el) {
                this.engineRef = el;
              }
            }}
            workspaces={this.workspaces}
            activeWorkspaceId={this.activeWorkspaceId}
            editorId={this.editorId}
            syncConfig={this.syncConfig}
            assetStorageConfig={this.assetStorageConfig}
            user={this.user}
            agentHome={this.chatBoxElement}
            activeAgentId={this.isChatBoxVisible ? (this.chatBoxAgent?.id ?? null) : null}
            userStatus={this.userStatus}
            userCursorActions={this.userCursorActions}
            chatSession={this.chatSession}
            scaleMax={this.scaleMax}
            lockDrawingScale={this.lockDrawingScale}
            scaleMin={this.scaleMin}
            cursorTarget={this.cursorTarget}
            viewportBoundaryLeft={this.viewportBoundaryLeft}
            viewportBoundaryRight={this.viewportBoundaryRight}
            viewportBoundaryTop={this.viewportBoundaryTop}
            viewportBoundaryBottom={this.viewportBoundaryBottom}
            isPanningEnabled={this.isPanningEnabled}
            isZoomingEnabled={this.isZoomingEnabled}
            theme={this.theme}
            themes={this.themes}
            isWatermarkVisible={this.isWatermarkVisible}
            locale={this.locale}
            locales={this.locales}
            fallbackLocale={this.fallbackLocale}
            debugInfo={this.debugInfo}
            globalContextMenuItems={this.globalContextMenuItems}
            objectContextMenuItems={this.objectContextMenuItems}
            widgets={this.widgets}
            objectTitlebar={this.objectTitlebar}
            objectConfig={this.objectConfig}
            tools={tools}
            onIsEngineReady={(event) => this.onEngineReady(event)}
            onWorkspacesChange={(event) => this.handleWorkspacesChange(event)}
            onActiveWorkspaceChange={(event) =>
              this.handleActiveWorkspaceChange(event)
            }
            onObjectsChange={(event) => this.handleObjectsChange(event)}
            onObjectsAdded={(event) => this.handleObjectsAdded(event)}
            onObjectsRemoved={(event) => this.handleObjectsRemoved(event)}
            onObjectsUpdated={(event) => this.handleObjectsUpdated(event)}
            onObjectsSelectionChange={(event) =>
              this.handleObjectsSelectionChange(event)
            }
            onUndoStateChange={(event) => this.handleUndoStateChange(event)}
            onObjectsInViewportChange={(event) =>
              this.handleObjectsInViewportChange(event)
            }
            onViewportChange={(event) => this.handleViewportChange(event)}
            onAwarenessChange={(event) => this.handleAwarenessChange(event)}
            onNotificationsChange={(event) =>
              this.handleNotificationsChange(event)
            }
            onContextMenuStateChange={(event) =>
              this.handleContextMenuStateChange(event)
            }
            onAgentsChange={(event) => this.handleAgentsChange(event)}
            onObjectTitlebarAction={(event) =>
              this.handleObjectTitlebarAction(event)
            }
            onCursorLabelAction={(event) => this.handleCursorLabelAction(event)}
            onCursorLabelClick={(event) => this.handleCursorLabelClick(event)}
            onObjectTitlebarMenuStateChange={(event) =>
              this.handleObjectTitlebarMenuStateChange(event)
            }
            onObjectElementHover={(event) =>
              this.handleObjectElementHover(event)
            }
            onObjectElementClick={(event) =>
              this.handleObjectElementClick(event)
            }
            onObjectElementPick={(event) => this.handleObjectElementPick(event)}
          ></upmade-engine>

          {this.isChatBoxVisible && (
            <upmade-chat-box
              ref={(el) => this.setChatBoxElement(el)}
              class={{ "keyboard-open": this.isVirtualKeyboardOpen }}
              mode={this.chatBoxMode}
              loading={this.isChatBoxBusy()}
              busyAgentIds={this.runningChatAgentIds}
              terms={this.resolvedTerms}
              chips={this.getRenderedChatBoxChips()}
              agent={this.getChatBoxAgentChip()}
              agents={this.getChatBoxAgents()}
              onAgentSelect={(event) => {
                event.stopPropagation();
                this.handleChatBoxAgentSelect(event.detail);
              }}
              onAgentRemove={(event) => {
                event.stopPropagation();
                this.handleChatBoxAgentRemove(event.detail);
              }}
              onChatSubmit={(event) => {
                event.stopPropagation();
                this.handleChatSubmit(event.detail);
              }}
              onChatStop={(event) => {
                event.stopPropagation();
                this.handleChatStop();
              }}
              onChatChipRemove={(event) => this.handleChatChipRemove(event)}
              menuItems={this.getRenderedChatBoxMenuItems()}
              onMenuItemSelect={(event) => {
                event.stopPropagation();
                this.handleChatBoxMenuItemSelect(event.detail);
              }}
              isAddAgentVisible={this.isChatBoxAddAgentVisible}
              agentMentionsEnabled={this.chatContext?.agentMentions !== false}
              agentMentionItems={this.getChatAgentMentionItems()}
              mentionItems={this.getChatMentionItems()}
              onAgentMentionQueryChange={(event) => {
                event.stopPropagation();
                void this.handleChatMentionQueryChange(event.detail);
              }}
              onMentionItemSelect={(event) => {
                event.stopPropagation();
                void this.handleChatMentionItemSelect(event.detail);
              }}
              onMentionItemRemove={(event) => {
                event.stopPropagation();
                this.handleChatMentionItemRemove(event.detail);
              }}
              onAgentMentionItemSelect={(event) => {
                event.stopPropagation();
                this.handleAgentMentionItemSelect(event.detail);
              }}
            ></upmade-chat-box>
          )}

          <upmade-toolbar
            visible={this.isToolbarVisible && !this.isChatBoxVisible}
            class={{ "keyboard-open": this.isVirtualKeyboardOpen }}
            ref={(el) => {
              if (el) {
                this.toolbarRef = el;
              }
            }}
            toolbarItems={normalizedToolbarItems}
            isUtilityPanelVisible={this.isUtilityPanelVisible}
            undoState={this.undoState ?? undefined}
            theme={this.theme}
            terms={this.resolvedTerms}
            widgets={this.registeredWidgets}
            onIsToolbarReady={() => (this.isToolbarReady = true)}
          ></upmade-toolbar>

          <div
            class={{
              "bottom-left-buttons": true,
              "keyboard-open": this.isVirtualKeyboardOpen,
            }}
          >
            <upmade-zoom-panel
              visible={this.isZoomPanelVisible}
              zoomPercent={this.currentZoomPercent}
              terms={this.resolvedTerms}
              onZoomIn={() => this.zoomIn()}
              onZoomOut={() => this.zoomOut()}
            ></upmade-zoom-panel>
          </div>

          <div class="top-right-buttons">
            <upmade-settings
              ref={(el) => {
                if (el) {
                  this.settingsRef = el;
                }
              }}
              shortcuts={[...this.shortcuts, ...this.editorShortcuts]}
              availableThemes={
                this.themes && this.themes.length > 0
                  ? this.themes.map((t) => t.name)
                  : ["light", "dark"]
              }
              availableLocales={this.availableLocaleOptions}
              settings={this.currentSettingsConfig}
              terms={this.resolvedTerms}
              onSettingsChange={(event) => this.handleSettingsChange(event)}
            ></upmade-settings>

            <upmade-export
              ref={(el) => {
                if (el) {
                  this.exportRef = el;
                }
              }}
              workspaceName={this.activeWorkspace?.name || "workspace"}
              terms={this.resolvedTerms}
              onExportPng={() => this.engineRef.exportViewportAsPng()}
              onExportSvg={() => this.engineRef.exportViewportAsSvg()}
              onExportJson={(event) =>
                this.engineRef.downloadAsJson(event.detail)
              }
            ></upmade-export>

            <upmade-active-users users={this.activeUsers}></upmade-active-users>

            {shouldShowCurrentUser && (
              <upmade-current-user
                user={this.user}
                terms={this.resolvedTerms}
                onClick={() => this.currentUserDialogRef?.open()}
              ></upmade-current-user>
            )}

            {shouldShowCurrentUser && (
              <upmade-current-user-dialog
                ref={(el) => {
                  if (el) {
                    this.currentUserDialogRef = el;
                  }
                }}
                user={this.user}
                terms={this.resolvedTerms}
                onLogoutRequest={this.handleCurrentUserLogout}
              ></upmade-current-user-dialog>
            )}

            {shouldShowLoginButton && (
              <upmade-button onButtonClick={() => this.loginDialogRef?.open()}>
                {this.resolvedTerms["login.dialogTitle"] ?? "Sign in"}
              </upmade-button>
            )}

            <upmade-more-menu
              ref={(el) => {
                if (el) {
                  this.moreMenuRef = el;
                }
              }}
              items={this.resolvedMoreMenuItems}
              visible={this.isMoreMenuVisible}
              terms={this.resolvedTerms}
            ></upmade-more-menu>

            <upmade-share-dialog
              ref={(el) => {
                if (el) {
                  this.shareDialogRef = el;
                }
              }}
              isPublic={this.currentIsPublic}
              workspaceId={this.activeWorkspace?.id}
              terms={this.resolvedTerms}
              onToggleIsPublic={this.handleToggleIsPublic}
            ></upmade-share-dialog>

            {this.loginConfig && (
              <upmade-login-dialog
                ref={(el) => {
                  if (el) {
                    this.loginDialogRef = el;
                  }
                }}
                providers={this.loginConfig.providers}
                dialogTitle={
                  this.loginConfig.title ??
                  this.resolvedTerms["login.dialogTitle"] ??
                  "Sign in"
                }
                subtitle={this.loginConfig.subtitle}
                onProviderLogin={this.handleProviderLogin}
              ></upmade-login-dialog>
            )}
          </div>
        </div>
      </Host>
    );
  }
}

/** What an entry of the chat box's `@` menu stands for: an agent on the board, or an object on it. */
type UpmadeChatMentionTarget = { kind: "agent"; agentId: string } | { kind: "object"; object: UpmadeBaseObject };

/** Prefixes of the IDs of the `@` menu's entries, so an agent and an object never share one. */
const CHAT_MENTION_AGENT_PREFIX = "agent:";
const CHAT_MENTION_OBJECT_PREFIX = "object:";

/** The agent the editor's agent chip addresses: an agent item, or an agent on the board by its name and colour. */
interface UpmadeChatBoxAgentTarget {
  /** The agent's ID, which is the chip's ID and `agentId`. */
  id: string;
  /** An agent item (`chatBoxAgentItems`), whose name follows the locale. */
  item?: UpmadeChatBoxAgentItem;
  name?: string;
  color?: string;
}

/**
 * `base`, or `base` with the smallest counter from 2 on that makes it free, joined by `separator`: e.g. "Pink 2" while
 * "Pink" is taken.
 */
function nextFreeName(base: string, separator: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) {
    return base;
  }
  let counter = 2;
  while (taken.has(`${base}${separator}${counter}`)) {
    counter++;
  }
  return `${base}${separator}${counter}`;
}
