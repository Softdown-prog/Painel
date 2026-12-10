#!/usr/bin/env python3
"""Restricted, single-owner Git SSH gateway; no shell and no arbitrary paths."""
import os
from pathlib import Path
import re
import sys

ROOT = Path('/var/lib/panel-git/repos')
GIT = '/usr/bin/git'
NAME = r'[a-z0-9][a-z0-9_-]{0,62}'
COMMAND = re.compile(r"(git-upload-pack|git-receive-pack) '((?:" + NAME + r")\.git)'", re.ASCII)


def resolve_command(command, root=ROOT):
    match = COMMAND.fullmatch(command)
    if not match:
        raise ValueError('unsupported Git command')
    operation, name = match.groups()
    if root.is_symlink() or not root.is_dir():
        raise ValueError('repository storage unavailable')
    repo = root / name
    if repo.is_symlink() or not repo.is_dir():
        raise ValueError('repository unavailable')
    # Repository directories are provisioned by an operator; clients cannot
    # create arbitrary paths or replace the root-owned directory entries.
    return operation.removeprefix('git-'), repo


def git_environment():
    # Do not inherit GIT_CONFIG_COUNT, GIT_DIR, hooks, shell or SSH variables.
    env = {'PATH': '/usr/bin:/bin', 'LC_ALL': 'C', 'HOME': '/nonexistent',
           'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': '/dev/null',
           'GIT_TERMINAL_PROMPT': '0'}
    if os.environ.get('GIT_PROTOCOL') in ('version=1', 'version=2'):
        env['GIT_PROTOCOL'] = os.environ['GIT_PROTOCOL']
    return env


def main(root=ROOT):
    try:
        operation, repo = resolve_command(os.environ.get('SSH_ORIGINAL_COMMAND', ''), root)
    except ValueError:
        print('Git: acesso ou repositorio nao permitido.', file=sys.stderr)
        return 1
    # All execution stays under the dedicated non-root SSH account.
    os.execve(GIT, [GIT, '-c', 'core.hooksPath=/dev/null',
                   '-c', 'receive.denyNonFastForwards=true',
                   '-c', 'receive.denyDeletes=true',
                   '-c', 'receive.fsckObjects=true',
                   '-c', 'receive.maxInputSize=134217728',
                   '-c', 'uploadpack.allowAnySHA1InWant=false',
                   '-c', 'uploadpack.allowReachableSHA1InWant=false',
                   '-c', 'uploadpack.allowTipSHA1InWant=false',
                   operation, str(repo)], git_environment())


if __name__ == '__main__':
    sys.exit(main())
