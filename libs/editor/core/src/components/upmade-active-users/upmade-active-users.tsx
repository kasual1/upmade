import { Component, Host, h, Prop } from '@stencil/core';
import { IUpmadeUser } from '@upmade/core';

@Component({
  tag: 'upmade-active-users',
  styleUrl: 'upmade-active-users.css',
  shadow: true,
})
export class UpmadeActiveUsers {
  /**
   * Array of active users to display
   */
  @Prop() users: IUpmadeUser[] = [];

  /**
   * Avatar size in pixels
   */
  @Prop() avatarSize: number = 40;

  /**
   * Maximum number of avatars to show before overflow text
   */
  @Prop() maxVisible: number = 3;

  /**
   * Overlap offset in pixels (negative margin between avatars)
   */
  @Prop() overlap: number = 20;

  private getDisplayName(user: IUpmadeUser): string {
    return (
      user.displayName ??
      ([user.firstName, user.lastName].filter(Boolean).join(' ') ||
      user.email ||
      'User')
    );
  }

  render() {
    const users = this.users ?? [];
    if (users.length === 0) {
      return <Host style={{ display: 'none' }}></Host>;
    }

    const visibleUsers = users.slice(0, this.maxVisible);
    const hidden = users.slice(this.maxVisible);

    return (
      <Host style={{ '--avatar-overlap': `-${this.overlap}px` }}>
        <div class="avatars">
          {visibleUsers.map((user, index) => (
            <div
              key={user.id}
              class="avatar-wrapper"
              style={{
                marginLeft: index > 0 ? `var(--avatar-overlap)` : '0px',
                zIndex: `${visibleUsers.length - index}`,
              }}
            >
              <upmade-avatar user={user} size={this.avatarSize}></upmade-avatar>
              <span class="avatar-tooltip">{this.getDisplayName(user)}</span>
            </div>
          ))}
        </div>
        {hidden.length > 0 && (
          <span class="overflow-count">
            +{hidden.length}
            <span class="avatar-tooltip">
              {hidden.map(user => (
                <div key={user.id}>{this.getDisplayName(user)}</div>
              ))}
            </span>
          </span>
        )}
      </Host>
    );
  }
}
