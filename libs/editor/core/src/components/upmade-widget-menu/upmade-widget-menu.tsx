import { Component, Event, EventEmitter, Host, Method, Prop, State, h } from '@stencil/core';
import { UpmadeTermKey, UpmadeWidgetInfo, UpmadeWidgetInfoHelper } from '@upmade/core';
import { isComposingKey, isKeyboardClick } from '../../utils/keyboard.helper';

/** With more widgets than this, the menu has a search field. */
const MAX_WITHOUT_SEARCH = 8;

/** The widgets that can be placed, with their icons, titles and descriptions. */
@Component({
  tag: 'upmade-widget-menu',
  styleUrl: 'upmade-widget-menu.css',
  shadow: true,
})
export class UpmadeWidgetMenu {
  @Prop() widgets: UpmadeWidgetInfo[] = [];

  /** Resolved localized strings keyed by term key, supplied by the editor. */
  @Prop() terms: Partial<Record<UpmadeTermKey, string>> = {};

  /** Emitted with the widget that was picked, and whether the keyboard was used for it. */
  @Event() widgetSelect: EventEmitter<{ widget: UpmadeWidgetInfo; isKeyboard: boolean }>;

  @State() query: string = '';

  private searchRef?: HTMLInputElement;
  private listRef?: HTMLElement;

  /** Clears the search and shows the list from its start. */
  @Method()
  async reset(): Promise<void> {
    this.query = '';
    this.listRef?.scrollTo?.(0, 0);
  }

  private get hasSearch(): boolean {
    return this.widgets.length > MAX_WITHOUT_SEARCH;
  }

  private get shownWidgets(): UpmadeWidgetInfo[] {
    const query = this.hasSearch ? this.query.trim().toLowerCase() : '';
    return this.widgets.filter(({ title, description }) => `${title}\n${description}`.toLowerCase().includes(query));
  }

  private handleSearchKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Enter' && !isComposingKey(event) && this.shownWidgets.length > 0) {
      event.preventDefault();
      this.widgetSelect.emit({ widget: this.shownWidgets[0], isKeyboard: true });
    }
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    // The event comes from inside the shadow DOM, so its target is this element.
    const [focused] = event.composedPath();
    const isInSearch = focused === this.searchRef;
    const items = Array.from(this.listRef?.querySelectorAll<HTMLElement>('.widget') ?? []);
    const index = items.indexOf(focused as HTMLElement);
    let next: HTMLElement | undefined;

    if (event.key === 'ArrowDown') {
      next = items[index + 1] ?? this.searchRef ?? items[0];
    } else if (event.key === 'ArrowUp') {
      next = isInSearch ? items[items.length - 1] : items[index - 1] ?? this.searchRef ?? items[items.length - 1];
    } else if (event.key === 'Home' && !isInSearch) {
      next = items[0];
    } else if (event.key === 'End' && !isInSearch) {
      next = items[items.length - 1];
    } else {
      return;
    }
    event.preventDefault();
    next?.focus();
  };

  render() {
    const widgets = this.shownWidgets;

    return (
      <Host onKeyDown={this.handleKeyDown}>
        {this.hasSearch && (
          <input
            class="search"
            type="search"
            data-testid="widget-menu-search"
            value={this.query}
            placeholder={this.terms['widget.search'] ?? 'Search widgets'}
            aria-label={this.terms['widget.search'] ?? 'Search widgets'}
            autocomplete="off"
            ref={el => (this.searchRef = el)}
            onInput={event => (this.query = (event.target as HTMLInputElement).value)}
            onKeyDown={this.handleSearchKeyDown}
          />
        )}
        <div class="list" role="menu" aria-label={this.terms['toolbar.widgets'] ?? 'Widgets'} ref={el => (this.listRef = el)}>
          {widgets.map((widget, index) => (
            <button
              key={widget.id}
              class="widget"
              type="button"
              role="menuitem"
              data-testid={`widget-menu-${widget.id}`}
              aria-label={widget.title}
              aria-describedby={`description-${index}`}
              tabIndex={index === 0 ? 0 : -1}
              onClick={event => this.widgetSelect.emit({ widget, isKeyboard: isKeyboardClick(event) })}
            >
              {UpmadeWidgetInfoHelper.isImage(widget.icon) ? <img src={widget.icon} alt="" draggable={false} /> : <upmade-icon name={widget.icon} size={24}></upmade-icon>}
              <span class="text">
                <span class="title">{widget.title}</span>
                <span class="description" id={`description-${index}`}>
                  {widget.description}
                </span>
              </span>
            </button>
          ))}
        </div>
        <div class="no-results" role="status">
          {widgets.length === 0 && (this.terms['widget.noResults'] ?? 'No widgets found')}
        </div>
      </Host>
    );
  }
}
