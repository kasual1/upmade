import { UpmadeTheme } from '../interfaces/theme.interface';

/**
 * Dark theme preset
 *
 * Mirrors the structure of the light theme: neutral zinc surfaces, soft
 * layered shadows, hairline borders and pink (#FF6AB5) as the accent for
 * active and selected states.
 */
export const darkTheme: UpmadeTheme = {
  name: 'dark',

  global: {
    borderColor: '#2e2e33',
    dividerColor: '#2e2e33',
    focusColor: '#FF6AB5',
    focusRingColor: '#FF6AB5',
    fontFamily: 'sans-serif',
    iconColor: 'currentColor',
    primaryColor: '#FF6AB5',
    primaryHoverColor: '#ff85c3',
    primaryTextColor: '#ffffff',
    scrollbarThumbColor: '#3a3a40',
    textPrimary: '#fafafa',
    textSecondary: '#d4d4d8',
  },

  pillTabs: {
    background: '#141416',
    tabBackground: 'transparent',
    tabBackgroundHover: 'rgba(255, 255, 255, 0.05)',
    tabBackgroundSelected: '#2a2a2f',
    tabLabelMaxWidth: '10rem',
    tabShadowSelected: '0 1px 2px rgba(0, 0, 0, 0.4), 0 2px 6px rgba(0, 0, 0, 0.3)',
    tabTextColor: '#a1a1aa',
    tabTextColorSelected: '#fafafa',
  },

  text: {
    selectionBackgroundColor: '#FF6AB5',
    selectionColor: '#ffffff',
  },

  textInput: {
    background: '#141416',
    borderColor: '#34343a',
    borderRadius: '6px',
    focusBorderColor: '#FF6AB5',
    hoverBorderColor: '#45454c',
    labelColor: '#d4d4d8',
    placeholderColor: '#71717a',
    selectionBackground: '#FF6AB5',
    selectionColor: '#ffffff',
    suffixBackground: '#232327',
    suffixColor: '#a1a1aa',
    textColor: '#e4e4e7',
  },

  selection: {
    borderColor: '#FF6AB5',
    boxBackgroundColor: 'rgba(255, 106, 181, 0.16)',
    boxBorderColor: 'rgba(255, 106, 181, 0.5)',
    handleColor: '#1c1c1f',
    handleStrokeColor: '#FF6AB5'
  },

  checkerboard: {
    colorDark: '#2a2a2f',
    colorLight: '#3a3a40',
  },

  backToContent: {
    activeBackgroundColor: 'hsl(0, 0%, 100%, 10%)',
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45)',
    color: '#fafafa',
    hoverBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
  },

  colorPalette: {
    circleBorderColor: '#3f3f46',
    hoverBackgroundColor: '#2a2a2f',
    selectedBackgroundColor: '#2a2a2f',
  },

  contextMenu: {
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45)',
    dividerColor: 'rgba(255, 255, 255, 0.08)',
    itemActiveBackgroundColor: 'hsl(0, 0%, 100%, 10%)',
    itemColor: '#e4e4e7',
    itemDisabledColor: '#5c5c63',
    itemHoverBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
  },

  toolbar: {
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45)',
    controlActiveBackgroundColor: 'hsl(0, 0%, 100%, 10%)',
    controlColor: '#fafafa',
    controlHoverBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
    controlSelectedBackgroundColor: '#FF6AB5',
    controlSelectedColor: '#ffffff',
    separatorColor: '#2e2e33',
  },

  button: {
    primaryActiveBackgroundColor: '#f0559f',
    primaryBackgroundColor: '#FF6AB5',
    primaryColor: '#ffffff',
    primaryHoverBackgroundColor: '#ff85c3',
    textActiveBackgroundColor: 'rgba(255, 255, 255, 0.1)',
    textColor: '#FF6AB5',
    textHoverBackgroundColor: 'rgba(255, 255, 255, 0.06)',
  },

  currentUserDialog: {
    emailColor: '#a1a1aa',
    logoutButtonActiveBackgroundColor: '#f0559f',
    logoutButtonBackgroundColor: '#FF6AB5',
    logoutButtonHoverBackgroundColor: '#ff85c3',
    nameColor: '#fafafa',
  },

  dialog: {
    backdropColor: 'rgba(0, 0, 0, 0.6)',
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 14px 36px rgba(0, 0, 0, 0.55)',
    closeButtonActiveBackground: 'hsl(0, 0%, 100%, 10%)',
    closeButtonBackground: 'transparent',
    closeButtonColor: '#d4d4d8',
    closeButtonHoverBackground: 'hsl(0, 0%, 100%, 6%)',
    closeButtonHoverColor: '#fafafa',
    footerBorder: '1px solid #2e2e33',
    headerBorder: '1px solid #2e2e33',
    titleColor: '#fafafa',
  },

  object: {
    borderRadius: '12px',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 14px 36px rgba(0, 0, 0, 0.5)',
  },

  objectAppear: {
    animationDuration: '600ms',
    animationEasing: 'cubic-bezier(0.33, 1, 0.68, 1)',
    distance: '14px',
    stagger: '110ms',
  },

  image: {
    dropShadow: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.4)) drop-shadow(0 14px 36px rgba(0, 0, 0, 0.5))',
  },

  loadingPlaceholder: {
    animationDuration: '1.6s',
    backgroundColor: '#232327',
    glareColor: 'rgba(255, 255, 255, 0.06)',
  },

  loginDialog: {
    buttonActiveBackground: '#2e2e33',
    buttonBackground: '#1c1c1f',
    buttonBorderColor: '#34343a',
    buttonHoverBackground: '#232327',
    buttonHoverBorderColor: '#45454c',
    buttonTextColor: '#e4e4e7',
    spinnerActiveColor: '#FF6AB5',
    spinnerColor: '#3f3f46',
    subtitleColor: '#a1a1aa',
  },

  dropdown: {
    accentColor: '#FF6AB5',
    background: '#141416',
    borderColor: '#34343a',
    borderRadius: '6px',
    hoverBorderColor: '#45454c',
    hoverBackgroundColor: '#2a2a2f',
    menuBorderRadius: '6px',
    selectedBackgroundColor: 'rgba(255, 106, 181, 0.14)',
    textColor: '#e4e4e7',
  },

  elementHighlight: {
    backgroundColor: 'rgba(255, 106, 181, 0.14)',
    color: '#FF6AB5',
    labelTextColor: '#ffffff',
  },

  engine: {
    backgroundColor: '#121214',
  },

  snap: {
    indicatorFill: 'rgba(255, 106, 181, 0.3)',
    indicatorFillInactive: 'rgba(255, 106, 181, 0.18)',
    indicatorStroke: '#FF6AB5',
    indicatorStrokeInactive: 'rgba(255, 106, 181, 0.5)',
    lineStroke: 'rgba(255, 255, 255, 0.25)',
  },

  fontSize: {
    hoverBackgroundColor: '#2a2a2f',
    selectedBackgroundColor: '#2a2a2f',
    textColor: '#e4e4e7',
  },

  lineEndings: {
    hoverBackgroundColor: '#2a2a2f',
    labelColor: '#a1a1aa',
    optionBackground: '#1c1c1f',
    selectedBackgroundColor: '#2a2a2f',
  },

  masterDetail: {
    backButtonColor: '#d4d4d8',
    backgroundColor: '#1c1c1f',
    detailBackgroundColor: '#1c1c1f',
    detailFocusOutline: '2px solid #FF6AB5',
    menuBackgroundColor: '#1c1c1f',
    menuBorderRight: '1px solid #2e2e33',
    menuItemActiveBackgroundColor: 'hsl(0, 0%, 100%, 10%)',
    menuItemBackgroundColor: 'transparent',
    menuItemChevronColor: '#71717a',
    menuItemColor: '#e4e4e7',
    menuItemDisabledColor: '#5c5c63',
    menuItemFocusOutline: '2px solid #FF6AB5',
    menuItemHoverBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
    menuItemSelectedBackgroundColor: '#FF6AB5',
    menuItemSelectedColor: '#ffffff',
    menuItemSelectedHoverBackgroundColor: '#FF6AB5',
  },

  menu: {
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45)',
    itemButtonHoverBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
    itemChildOpenBackgroundColor: 'hsl(0, 0%, 100%, 4%)',
    itemColor: '#e4e4e7',
    itemEditingBackgroundColor: '#2a2a2f',
    itemInputBorder: '1px solid #FF6AB5',
    itemInputBorderColorOnSelected: '#ffffff',
    itemInputCaretColor: '#e4e4e7',
    itemInputCaretColorOnSelected: '#ffffff',
    itemInputSelectionColor: '#FF6AB5',
    itemInputSelectionColorOnSelected: 'rgba(255, 255, 255, 0.45)',
    itemInputSelectionTextColor: '#ffffff',
    itemInputSelectionTextColorOnSelected: '#ffffff',
    itemOverlayBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
    itemSelectedBackgroundColor: '#FF6AB5',
    itemSelectedColor: '#ffffff',
  },

  moreMenu: {
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    borderRadius: '12px',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45)',
    buttonActiveBackgroundColor: 'hsl(0, 0%, 100%, 10%)',
    buttonColor: '#fafafa',
    buttonHoverBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
    innerBorderRadius: '12px',
  },

  notificationCard: {
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    borderRadius: '12px',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45)',
    color: '#e4e4e7',
    dismissButtonActiveBackgroundColor: 'hsl(0, 0%, 100%, 10%)',
    dismissButtonBackgroundColor: 'transparent',
    dismissButtonBorderRadius: '6px',
    dismissButtonColor: '#a1a1aa',
    dismissButtonHoverBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
    dismissButtonSize: '24px',
    errorPillBackgroundColor: 'rgba(239, 68, 68, 0.16)',
    errorPillColor: '#fca5a5',
    headerGap: '8px',
    headerMarginBottom: '8px',
    headerRightGap: '6px',
    infoPillBackgroundColor: 'rgba(255, 106, 181, 0.16)',
    infoPillColor: '#ff9fcf',
    maxWidth: '360px',
    messageColor: 'inherit',
    messageFontSize: '14px',
    messageLineHeight: '1.45',
    padding: '12px 14px',
    pillBackgroundColor: 'rgba(255, 106, 181, 0.16)',
    pillBorderRadius: '999px',
    pillColor: '#ff9fcf',
    pillFontSize: '12px',
    pillFontWeight: '600',
    pillHeight: '22px',
    pillPadding: '0 8px',
    timestampColor: '#71717a',
    timestampFontSize: '12px',
    warningPillBackgroundColor: 'rgba(245, 158, 11, 0.16)',
    warningPillColor: '#fcd34d',
  },

  numericInput: {
    borderColor: '#34343a',
    borderRadius: '6px',
    focusBorderColor: '#FF6AB5',
    hoverBorderColor: '#45454c',
    inputBackground: '#141416',
    labelColor: '#a1a1aa',
    selectionBackground: '#FF6AB5',
    selectionColor: '#ffffff',
    spinnerActiveBackground: 'hsl(0, 0%, 100%, 10%)',
    spinnerBackground: 'transparent',
    spinnerBorderRadius: '5px',
    spinnerColor: '#d4d4d8',
    spinnerHoverBackground: 'hsl(0, 0%, 100%, 6%)',
    textColor: '#e4e4e7',
  },

  opacitySlider: {
    activeColor: '#FF6AB5',
    thumbBorderColor: '#FF6AB5',
    thumbColor: '#ffffff',
    trackColor: '#34343a',
  },

  settings: {
    contentHeadingColor: '#fafafa',
    contentTextColor: '#d4d4d8',
    descriptionColor: '#a1a1aa',
    labelColor: '#e4e4e7',
    shortcutItemBg: '#232327',
    shortcutKeyBg: '#1c1c1f',
    shortcutKeyBorder: '#34343a',
    shortcutKeyColor: '#d4d4d8',
  },

  shapeFill: {
    hoverBackgroundColor: '#2a2a2f',
    optionBackground: '#1c1c1f',
    selectedBackgroundColor: '#2a2a2f',
  },

  shareDialog: {
    borderColor: '#2e2e33',
    copyButtonBackground: '#1c1c1f',
    copyButtonColor: '#d4d4d8',
    copyButtonHoverBackground: '#2a2a2f',
    copyButtonHoverColor: '#fafafa',
    copySuccessBackground: 'rgba(34, 197, 94, 0.18)',
    copySuccessColor: '#86efac',
    descriptionColor: '#a1a1aa',
    inputBackground: '#141416',
    inputBorderColor: '#34343a',
    inputTextColor: '#e4e4e7',
    labelColor: '#e4e4e7',
    revokeButtonBorderColor: '#f87171',
    revokeButtonColor: '#f87171',
    revokeButtonHoverBackground: '#ef4444',
    revokeButtonHoverColor: '#ffffff',
    selectionColor: 'rgba(255, 106, 181, 0.4)',
  },

  slideToggle: {
    thumbColor: '#ffffff',
    thumbSize: '18px',
    trackCheckedColor: '#FF6AB5',
    trackColor: '#3f3f46',
    transitionDuration: '0.2s',
  },

  splitButton: {
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45)',
    color: '#fafafa',
    dividerBackgroundColor: '#2e2e33',
    hoverBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
  },

  strokeSize: {
    hoverBackgroundColor: '#2a2a2f',
    selectedBackgroundColor: '#2a2a2f',
  },

  tooltip: {
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45)',
    color: '#fafafa',
  },

  utilityPanel: {
    backgroundColor: '#2a2a2f',
    buttonColor: '#d4d4d8',
    buttonHoverBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
    separatorColor: 'hsl(0, 0%, 100%, 10%)',
  },



  watermark: {
    background: 'rgba(28, 28, 31, 0.9)',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45)',
    color: '#a1a1aa',
    logoColor: '#fafafa',
  },

  chatBox: {
    accentColor: '#FF6AB5',
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    borderRadius: '16px',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45)',
    buttonBackgroundColor: '#FF6AB5',
    buttonBorderRadius: '10px',
    buttonInset: '4px',
    buttonColor: '#ffffff',
    buttonHoverBackgroundColor: '#ff85c3',
    caretColor: '#FF6AB5',
    caretWidth: '2px',
    chipBoxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45)',
    chipMutedTextColor: '#a1a1aa',
    collapsedPaddingY: '8px',
    selectionBackgroundColor: '#FF6AB5',
    selectionColor: '#ffffff',
    scrollbarThumbColor: '#3f3f46',
    fontSize: '16px',
    inputBackgroundColor: 'transparent',
    inputBorderRadius: '12px',
    inputMinHeight: '0px',
    padding: '4px',
    placeholderColor: '#71717a',
    textColor: '#fafafa',
    width: '420px',
  },

  zoomPanel: {
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    borderRadius: '12px',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45)',
    buttonActiveBackgroundColor: 'hsl(0, 0%, 100%, 10%)',
    buttonBorderRadius: '8px',
    buttonHoverBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
    buttonSize: '32px',
    gap: '4px',
    iconColor: '#fafafa',
    padding: '4px',
  },

  titlebar: {
    activeBackgroundColor: '#3a1f2e',
    activeBorder: 'none',
    activeBoxShadow: 'none',
    activeButtonFilledBackgroundColor: '#FF6AB5',
    activeIconColor: '#FF6AB5',
    activeMutedTextColor: 'rgba(255, 106, 181, 0.6)',
    activeTextColor: '#FF6AB5',
    backgroundColor: '#1f1f22',
    border: 'none',
    borderRadius: '8px',
    boxShadow: 'none',
    buttonBorderRadius: '6px',
    buttonFilledBackgroundColor: '#52525b',
    buttonFilledColor: '#ffffff',
    buttonHoverBackgroundColor: 'rgba(255, 255, 255, 0.06)',
    buttonOutlineColor: 'currentColor',
    buttonPressedBackgroundColor: 'rgba(255, 255, 255, 0.1)',
    buttonSize: '22px',
    focusRing: '2px solid #FF6AB5',
    fontFamily: 'var(--upmade-global-font-family, sans-serif)',
    fontSize: '12px',
    fontWeight: '400',
    gap: '4px',
    height: '28px',
    hoverBackgroundColor: '#26262a',
    iconColor: '#a1a1aa',
    inputBackgroundColor: 'rgba(255, 255, 255, 0.08)',
    inputPadding: '3px 6px',
    iconSize: '16px',
    mutedTextColor: '#71717a',
    offset: '6px',
    paddingX: '6px',
    selectionBackgroundColor: '#FF6AB5',
    selectionColor: '#ffffff',
    textColor: '#a1a1aa',
    titleFontWeight: '600',
    transition: 'background-color 120ms ease, color 120ms ease',
  },

  titlebarMenu: {
    backgroundColor: '#1c1c1f',
    border: '1px solid #2e2e33',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45)',
    itemColor: '#e4e4e7',
    itemHoverBackgroundColor: 'hsl(0, 0%, 100%, 6%)',
  },
};
