/**
 * Theme name type for available themes
 */
export type ThemeName = 'light' | 'dark' | (string & NonNullable<unknown>);

/**
 * Complete theme definition with all CSS variable values grouped by category
 */
export interface UpmadeTheme {
  /** Theme identifier */
  name: ThemeName;

  /** Global variables */
  global?: {
    agenticCursorFadeDelay?: string;
    agenticCursorFadeDuration?: string;
    agenticCursorFadedOpacity?: string;
    agenticCursorFontFamily?: string;
    agenticCursorIdleHideDelay?: string;
    /** Colour of the buttons inside agents' cursor labels (e.g. stop) */
    agenticCursorLabelActionColor?: string;
    /** Background of those buttons when hovered */
    agenticCursorLabelActionHoverBackgroundColor?: string;
    agenticCursorLabelBackgroundColor?: string;
    agenticCursorLabelBorderColor?: string;
    agenticCursorLabelBorderRadius?: string;
    agenticCursorLabelBoxShadow?: string;
    agenticCursorLabelDotSize?: string;
    agenticCursorLabelFontSize?: string;
    /** Size of the icon before the name on agents' cursor labels; 18px if unset */
    agenticCursorLabelIconSize?: string;
    agenticCursorLabelTextColor?: string;
    agenticCursorRippleSize?: string;
    agenticCursorRotationHandleBorderWidth?: string;
    agenticCursorRotationHandleFill?: string;
    agenticCursorSelectionBorderWidth?: string;
    agenticCursorSelectionFillOpacity?: string;
    agenticCursorSelectionLabelOffset?: string;
    agenticCursorStatusBackgroundColor?: string;
    agenticCursorStatusFontSize?: string;
    agenticCursorStatusMaxLines?: string;
    agenticCursorStatusMaxWidth?: string;
    agenticCursorStatusTextColor?: string;
    borderColor?: string;
    cursorTrailColor?: string;
    cursorTrailOpacity?: string;
    defaultCursor?: string;
    dividerColor?: string;
    focusColor?: string;
    focusRingColor?: string;
    fontFamily?: string;
    iconColor?: string;
    iframeDefaultCursor?: string;
    iframePointerCursor?: string;
    name?: string;
    pointerCursor?: string;
    primaryColor?: string;
    primaryHoverColor?: string;
    primaryTextColor?: string;
    scrollbarThumbColor?: string;
    textPrimary?: string;
    textSecondary?: string;
  };

  /** Active users variables */
  activeUsers?: {
    agentBadgeBackground?: string;
    agentBadgeColor?: string;
    agentRingWidth?: string;
    avatarBorderColor?: string;
    fontFamily?: string;
    overflowColor?: string;
    overflowFontSize?: string;
    tooltipBackground?: string;
    tooltipColor?: string;
  };

  /** Avatar variables */
  avatar?: {
    border?: string;
    defaultBackground?: string;
    defaultColor?: string;
    initialsColor?: string;
    initialsFontFamily?: string;
    initialsFontWeight?: string;
  };

  /** Awareness variables */
  awareness?: {
    /** Colour of the buttons inside collaborators' cursor labels */
    cursorLabelActionColor?: string;
    /** Background of those buttons when hovered */
    cursorLabelActionHoverBackgroundColor?: string;
    cursorLabelBackgroundColor?: string;
    cursorLabelBorderColor?: string;
    cursorLabelBorderRadius?: string;
    cursorLabelBoxShadow?: string;
    cursorLabelDotSize?: string;
    cursorLabelFontSize?: string;
    /** Size of the icon before the name on collaborators' cursor labels; 18px if unset */
    cursorLabelIconSize?: string;
    cursorLabelTextColor?: string;
    cursorStatusMaxWidth?: string;
    cursorTransitionDuration?: string;
    fontFamily?: string;
    selectionLabelOffset?: string;
  };

  /** Back to content variables */
  backToContent?: {
    activeBackgroundColor?: string;
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    color?: string;
    fontSize?: string;
    fontWeight?: string;
    gap?: string;
    height?: string;
    hoverBackgroundColor?: string;
    padding?: string;
    zIndex?: string;
  };

  /** Button variables */
  button?: {
    borderRadius?: string;
    fontFamily?: string;
    fontSize?: string;
    fontWeight?: string;
    padding?: string;
    primaryActiveBackgroundColor?: string;
    primaryBackgroundColor?: string;
    primaryColor?: string;
    primaryHoverBackgroundColor?: string;
    secondaryActiveBackgroundColor?: string;
    secondaryBackgroundColor?: string;
    secondaryColor?: string;
    secondaryHoverBackgroundColor?: string;
    textActiveBackgroundColor?: string;
    textColor?: string;
    textHoverBackgroundColor?: string;
    width?: string;
  };

  /** Chat box variables */
  chatBox?: {
    /** Colour of the chip icons and focus outlines; the button background colour if unset */
    accentColor?: string;
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    buttonBackgroundColor?: string;
    /** Corner radius of the send button; 50% (a circle) if unset */
    buttonBorderRadius?: string;
    buttonColor?: string;
    buttonHoverBackgroundColor?: string;
    /** Distance of the "+" and send buttons from the left and right inner edges; 10px if unset */
    buttonInset?: string;
    caretColor?: string;
    caretWidth?: string;
    /** Background of the context chips above the input (e.g. a mentioned object) */
    chipBackgroundColor?: string;
    /** Border of the context chips above the input */
    chipBorder?: string;
    chipBoxShadow?: string;
    chipMutedTextColor?: string;
    /** Top and bottom padding of the input in the single-row (collapsed) mode; 14px if unset */
    collapsedPaddingY?: string;
    /** Colour of the thin divider lines inside the chat box's agent menu */
    dividerColor?: string;
    fontSize?: string;
    inputBackgroundColor?: string;
    inputBorderRadius?: string;
    inputMinHeight?: string;
    /** Colour of an object mention (e.g. "@Shape") in the input */
    mentionColor?: string;
    /** Colour an agent's own colour is mixed with (22%) in its mentions, to keep them readable on the box */
    mentionMixColor?: string;
    /** Icon colour of the "+" menu button and the round agent buttons */
    menuButtonColor?: string;
    /** Background of the menu buttons when hovered, focused or open */
    menuButtonHoverBackgroundColor?: string;
    menuItemHeight?: string;
    padding?: string;
    placeholderColor?: string;
    scrollbarThumbColor?: string;
    selectionBackgroundColor?: string;
    selectionColor?: string;
    textColor?: string;
    touchTargetSize?: string;
    width?: string;
  };

  /** Checkerboard variables */
  checkerboard?: {
    colorDark?: string;
    colorLight?: string;
  };

  /** Color palette variables */
  colorPalette?: {
    circleBorderColor?: string;
    hoverBackgroundColor?: string;
    selectedBackgroundColor?: string;
  };

  /** Context menu variables */
  contextMenu?: {
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    dividerColor?: string;
    dividerMargin?: string;
    fontFamily?: string;
    itemActiveBackgroundColor?: string;
    itemBorderRadius?: string;
    itemColor?: string;
    itemDisabledColor?: string;
    itemFontSize?: string;
    itemGap?: string;
    itemHoverBackgroundColor?: string;
    itemPadding?: string;
    itemSpacing?: string;
    minWidth?: string;
    padding?: string;
  };

  /** Current user dialog variables */
  currentUserDialog?: {
    emailColor?: string;
    logoutButtonActiveBackgroundColor?: string;
    logoutButtonBackgroundColor?: string;
    logoutButtonColor?: string;
    logoutButtonHoverBackgroundColor?: string;
    nameColor?: string;
  };

  /** Dialog variables */
  dialog?: {
    backdropColor?: string;
    backgroundColor?: string;
    bodyPadding?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    closeButtonActiveBackground?: string;
    closeButtonBackground?: string;
    closeButtonBorderRadius?: string;
    closeButtonColor?: string;
    closeButtonHoverBackground?: string;
    closeButtonHoverColor?: string;
    fontFamily?: string;
    footerBorder?: string;
    footerGap?: string;
    footerPadding?: string;
    headerBorder?: string;
    headerPadding?: string;
    heightLarge?: string;
    heightMedium?: string;
    heightSmall?: string;
    maxHeight?: string;
    maxWidth?: string;
    titleColor?: string;
    titleFontSize?: string;
    titleFontWeight?: string;
    widthLarge?: string;
    widthMedium?: string;
    widthSmall?: string;
  };

  /** Dropdown variables */
  dropdown?: {
    accentColor?: string;
    background?: string;
    borderColor?: string;
    borderRadius?: string;
    hoverBackgroundColor?: string;
    hoverBorderColor?: string;
    menuBorderRadius?: string;
    selectedBackgroundColor?: string;
    textColor?: string;
    triggerFontSize?: string;
    triggerPadding?: string;
  };

  /** Dynamic object variables */
  dynamicObject?: {
    borderRadius?: string;
    boxShadow?: string;
  };

  /** Editor variables */
  editor?: {
    notificationAnimationDuration?: string;
    notificationAnimationEasing?: string;
    notificationDismissAnimationDuration?: string;
    notificationDismissAnimationEasing?: string;
    toolbarBottom?: string;
    toolbarTransform?: string;
    toolbarTransition?: string;
    toolbarTransitionDuration?: string;
    topCenterNotificationTop?: string;
    topCenterNotificationZIndex?: string;
    topLeftButtonsLeft?: string;
    topLeftButtonsTop?: string;
    topRightButtonsRight?: string;
    topRightButtonsTop?: string;
  };

  /** Element highlight variables, for highlights and picking inside the content of objects such as `UpmadeIframeObject` */
  elementHighlight?: {
    backgroundColor?: string;
    color?: string;
    labelTextColor?: string;
  };

  /** Engine variables */
  engine?: {
    backgroundColor?: string;
  };

  /** Font size variables */
  fontSize?: {
    hoverBackgroundColor?: string;
    selectedBackgroundColor?: string;
    textColor?: string;
  };

  /** Iframe variables */
  iframe?: {
    borderRadius?: string;
    boxShadow?: string;
  };

  /** Image variables */
  image?: {
    /** Corner radius of images. Unset by default, so images keep square corners. */
    borderRadius?: string;
    /**
     * Shadow of images: a CSS `filter` of `drop-shadow()` functions, which follows the shape of transparent images.
     * `'none'` by default. Shown larger than the size they were added at, images keep the shadow of that size, so
     * zooming in does not make it ever more expensive to draw.
     */
    dropShadow?: string;
  };

  /** Line endings variables */
  lineEndings?: {
    hoverBackgroundColor?: string;
    labelColor?: string;
    optionBackground?: string;
    selectedBackgroundColor?: string;
  };

  /** Loading placeholder variables, for the placeholder the engine draws over objects whose `isLoading` is set */
  loadingPlaceholder?: {
    animationDuration?: string;
    backgroundColor?: string;
    /** Defaults to the radius of the object it covers, so content keeps its corners when it replaces the placeholder. */
    borderRadius?: string;
    /**
     * Defaults to `object.boxShadow`, so content keeps its shadow when it replaces the placeholder; over images, which
     * have no shadow by default, to none.
     */
    boxShadow?: string;
    glareColor?: string;
  };

  /** Login dialog variables */
  loginDialog?: {
    buttonActiveBackground?: string;
    buttonBackground?: string;
    buttonBorderColor?: string;
    buttonHoverBackground?: string;
    buttonHoverBorderColor?: string;
    buttonTextColor?: string;
    spinnerActiveColor?: string;
    spinnerColor?: string;
    subtitleColor?: string;
  };

  /** Master detail variables */
  masterDetail?: {
    backButtonColor?: string;
    backgroundColor?: string;
    detailBackgroundColor?: string;
    detailFocusOutline?: string;
    detailFocusOutlineOffset?: string;
    detailPadding?: string;
    gap?: string;
    menuBackgroundColor?: string;
    menuBorderRight?: string;
    menuGap?: string;
    menuItemActiveBackgroundColor?: string;
    menuItemBackgroundColor?: string;
    menuItemBorderRadius?: string;
    menuItemChevronColor?: string;
    menuItemColor?: string;
    menuItemDisabledColor?: string;
    menuItemFocusOutline?: string;
    menuItemFocusOutlineOffset?: string;
    menuItemFontSize?: string;
    menuItemFontWeight?: string;
    menuItemGap?: string;
    menuItemHoverBackgroundColor?: string;
    menuItemPadding?: string;
    menuItemSelectedBackgroundColor?: string;
    menuItemSelectedColor?: string;
    menuItemSelectedFontWeight?: string;
    menuItemSelectedHoverBackgroundColor?: string;
    menuMinWidth?: string;
    menuPadding?: string;
    menuWidth?: string;
    minHeight?: string;
  };

  /** Menu variables */
  menu?: {
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    fontFamily?: string;
    gap?: string;
    itemBorderRadius?: string;
    itemButtonHoverBackgroundColor?: string;
    itemChildOpenBackgroundColor?: string;
    itemColor?: string;
    itemEditingBackgroundColor?: string;
    itemFontSize?: string;
    itemHeight?: string;
    itemInputBorder?: string;
    itemInputBorderColorOnSelected?: string;
    itemInputCaretColor?: string;
    itemInputCaretColorOnSelected?: string;
    itemInputHeight?: string;
    itemInputSelectionColor?: string;
    itemInputSelectionColorOnSelected?: string;
    itemInputSelectionTextColor?: string;
    itemInputSelectionTextColorOnSelected?: string;
    itemMinHeight?: string;
    itemOverlayBackgroundColor?: string;
    itemPadding?: string;
    itemSelectedBackgroundColor?: string;
    itemSelectedColor?: string;
    padding?: string;
    width?: string;
  };

  /** More menu variables */
  moreMenu?: {
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    buttonActiveBackgroundColor?: string;
    buttonColor?: string;
    buttonHeight?: string;
    buttonHoverBackgroundColor?: string;
    buttonWidth?: string;
    innerBorderRadius?: string;
    padding?: string;
  };

  /** Notification card variables */
  notificationCard?: {
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    color?: string;
    dismissButtonActiveBackgroundColor?: string;
    dismissButtonBackgroundColor?: string;
    dismissButtonBorderRadius?: string;
    dismissButtonColor?: string;
    dismissButtonHoverBackgroundColor?: string;
    dismissButtonSize?: string;
    errorPillBackgroundColor?: string;
    errorPillColor?: string;
    headerGap?: string;
    headerMarginBottom?: string;
    headerRightGap?: string;
    infoPillBackgroundColor?: string;
    infoPillColor?: string;
    maxWidth?: string;
    messageColor?: string;
    messageFontSize?: string;
    messageLineHeight?: string;
    padding?: string;
    pillBackgroundColor?: string;
    pillBorderRadius?: string;
    pillColor?: string;
    pillFontSize?: string;
    pillFontWeight?: string;
    pillHeight?: string;
    pillPadding?: string;
    timestampColor?: string;
    timestampFontSize?: string;
    warningPillBackgroundColor?: string;
    warningPillColor?: string;
  };

  /** Numeric input variables */
  numericInput?: {
    borderColor?: string;
    borderRadius?: string;
    focusBorderColor?: string;
    hoverBorderColor?: string;
    inputBackground?: string;
    labelColor?: string;
    selectionBackground?: string;
    selectionColor?: string;
    spinnerActiveBackground?: string;
    spinnerBackground?: string;
    spinnerBorderRadius?: string;
    spinnerColor?: string;
    spinnerHoverBackground?: string;
    textColor?: string;
  };

  /**
   * Variables shared by the canvas objects that are cards: iframes and dynamic objects (see `iframe`,
   * `dynamicObject`). `borderRadius` and `boxShadow` are their defaults.
   */
  object?: {
    borderRadius?: string;
    boxShadow?: string;
  };

  /**
   * Appear animation of objects that app code or agents insert (`addObject(s)`, `agent.addObject()`) and of images
   * picked with the image tool: they fade in while they rise into place. Objects the user draws, pastes or
   * duplicates, objects of collaborators and loaded documents don't appear. Set `animationDuration` to `0s` to turn
   * it off. Respects `prefers-reduced-motion`. `animationDuration` and `stagger` must be plain times (`600ms`, `0.6s`):
   * the engine reads them to know when the animation ends.
   */
  objectAppear?: {
    animationDuration?: string;
    animationEasing?: string;
    /** How far below its place the object starts, in canvas units. */
    distance?: string;
    /** Delay between the objects inserted together, e.g. by one `addObjects()` call. */
    stagger?: string;
  };

  /** Opacity slider variables */
  opacitySlider?: {
    activeColor?: string;
    thumbBorderColor?: string;
    thumbColor?: string;
    trackColor?: string;
  };

  /** Pill tabs variables */
  pillTabs?: {
    background?: string;
    borderRadius?: string;
    tabBackground?: string;
    tabBackgroundHover?: string;
    tabBackgroundSelected?: string;
    tabBorderRadius?: string;
    tabLabelMaxWidth?: string;
    tabShadowSelected?: string;
    tabTextColor?: string;
    tabTextColorSelected?: string;
  };

  /** Portal variables */
  portal?: {
    maxHeight?: string;
    zIndex?: string;
  };

  /** Selection variables */
  selection?: {
    borderColor?: string;
    borderWidth?: string;
    boxBackgroundColor?: string;
    boxBorderColor?: string;
    handleColor?: string;
    handleSize?: string;
    handleStrokeColor?: string;
  };

  /** Settings variables */
  settings?: {
    contentHeadingColor?: string;
    contentTextColor?: string;
    descriptionColor?: string;
    labelColor?: string;
    shortcutItemBg?: string;
    shortcutKeyBg?: string;
    shortcutKeyBorder?: string;
    shortcutKeyColor?: string;
  };

  /** Shape fill variables */
  shapeFill?: {
    hoverBackgroundColor?: string;
    optionBackground?: string;
    selectedBackgroundColor?: string;
  };

  /** Share dialog variables */
  shareDialog?: {
    borderColor?: string;
    copyButtonBackground?: string;
    copyButtonColor?: string;
    copyButtonHoverBackground?: string;
    copyButtonHoverColor?: string;
    copySuccessBackground?: string;
    copySuccessColor?: string;
    descriptionColor?: string;
    inputBackground?: string;
    inputBorderColor?: string;
    inputTextColor?: string;
    labelColor?: string;
    qrBackground?: string;
    qrBorderColor?: string;
    revokeButtonBorderColor?: string;
    revokeButtonColor?: string;
    revokeButtonHoverBackground?: string;
    revokeButtonHoverColor?: string;
    selectionColor?: string;
  };

  /** Slide toggle variables */
  slideToggle?: {
    borderRadius?: string;
    height?: string;
    thumbColor?: string;
    thumbSize?: string;
    trackCheckedColor?: string;
    trackColor?: string;
    transitionDuration?: string;
    width?: string;
  };

  /** Snap variables */
  snap?: {
    indicatorFill?: string;
    indicatorFillInactive?: string;
    indicatorStroke?: string;
    indicatorStrokeInactive?: string;
    lineStroke?: string;
  };

  /** Split button variables */
  splitButton?: {
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    color?: string;
    dividerBackgroundColor?: string;
    dividerWidth?: string;
    fontSize?: string;
    gap?: string;
    hoverBackgroundColor?: string;
    padding?: string;
  };

  /** Stroke size variables */
  strokeSize?: {
    hoverBackgroundColor?: string;
    selectedBackgroundColor?: string;
  };

  /** Submenu variables */
  submenu?: {
    gap?: string;
  };

  /** Text object variables, also used for the text inside shapes */
  text?: {
    /** Colour of the blinking caret while editing a text or a shape's text; the text's own colour if unset. An agent typing draws its caret in its own colour instead */
    caretColor?: string;
    /** Width of that caret on screen, the same at every zoom level; 2px if unset */
    caretWidth?: string;
    selectionBackgroundColor?: string;
    selectionColor?: string;
  };

  /** Text input variables */
  textInput?: {
    background?: string;
    borderColor?: string;
    borderRadius?: string;
    focusBorderColor?: string;
    hoverBorderColor?: string;
    labelColor?: string;
    placeholderColor?: string;
    selectionBackground?: string;
    selectionColor?: string;
    suffixBackground?: string;
    suffixColor?: string;
    textColor?: string;
  };

  /** Titlebar variables */
  titlebar?: {
    activeBackgroundColor?: string;
    activeBorder?: string;
    activeBoxShadow?: string;
    activeButtonFilledBackgroundColor?: string;
    activeIconColor?: string;
    activeMutedTextColor?: string;
    activeTextColor?: string;
    agentBackgroundColor?: string;
    agentBackgroundMix?: string;
    agentTextColor?: string;
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    buttonBorderRadius?: string;
    buttonFilledBackgroundColor?: string;
    buttonFilledColor?: string;
    buttonHoverBackgroundColor?: string;
    buttonOutlineColor?: string;
    buttonPressedBackgroundColor?: string;
    buttonSize?: string;
    focusRing?: string;
    fontFamily?: string;
    fontSize?: string;
    fontWeight?: string;
    gap?: string;
    height?: string;
    hoverBackgroundColor?: string;
    iconColor?: string;
    iconSize?: string;
    inputBackgroundColor?: string;
    inputPadding?: string;
    mutedTextColor?: string;
    offset?: string;
    paddingX?: string;
    selectionBackgroundColor?: string;
    selectionColor?: string;
    textColor?: string;
    titleFontWeight?: string;
    transition?: string;
  };

  /** Titlebar menu variables, for the menu `upmade-editor` opens from a titlebar `menu` element */
  titlebarMenu?: {
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    fontFamily?: string;
    gap?: string;
    itemBorderRadius?: string;
    itemColor?: string;
    itemFontSize?: string;
    itemHeight?: string;
    itemHoverBackgroundColor?: string;
    itemPadding?: string;
    maxWidth?: string;
    minWidth?: string;
    padding?: string;
  };

  /** Toolbar variables */
  toolbar?: {
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    controlActiveBackgroundColor?: string;
    controlBorderRadius?: string;
    controlColor?: string;
    controlHoverBackgroundColor?: string;
    controlPadding?: string;
    controlSelectedBackgroundColor?: string;
    controlSelectedColor?: string;
    gap?: string;
    padding?: string;
    separatorColor?: string;
  };

  /** Tooltip variables */
  tooltip?: {
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    color?: string;
    padding?: string;
  };

  /** Utility panel variables */
  utilityPanel?: {
    backgroundColor?: string;
    buttonBorderRadius?: string;
    buttonColor?: string;
    buttonHoverBackgroundColor?: string;
    separatorColor?: string;
  };

  /** Watermark variables */
  watermark?: {
    background?: string;
    borderRadius?: string;
    boxShadow?: string;
    color?: string;
    fontFamily?: string;
    fontSize?: string;
    fontWeight?: string;
    /** Colour of the outlines of the Upmade logo (the pink agent) in the badge; the badge's text colour if unset */
    logoColor?: string;
    /** Height of the Upmade logo (the pink agent) in the badge; 16px if unset */
    logoSize?: string;
    offsetBottom?: string;
    offsetRight?: string;
    opacity?: string;
  };

  /** Widget menu variables */
  widgetMenu?: {
    /** Space between the widgets in the list */
    gap?: string;
    itemBorderRadius?: string;
    itemColor?: string;
    /** Colour of the descriptions and of "No widgets found" */
    itemDescriptionColor?: string;
    /** Background of the widget under the pointer or with keyboard focus */
    itemHoverBackgroundColor?: string;
    itemPadding?: string;
    /** Height from which the list scrolls; always smaller than the window */
    maxHeight?: string;
    /** Width of the menu; narrower on small screens */
    width?: string;
  };

  /** Zoom panel variables */
  zoomPanel?: {
    backgroundColor?: string;
    border?: string;
    borderRadius?: string;
    boxShadow?: string;
    buttonActiveBackgroundColor?: string;
    buttonBorderRadius?: string;
    buttonHoverBackgroundColor?: string;
    buttonSize?: string;
    gap?: string;
    iconColor?: string;
    padding?: string;
  };
}