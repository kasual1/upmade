const { bump, nextVersion } = require('./bump-shared');

bump((version) => nextVersion(version, 'preview'));
