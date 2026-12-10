"""Real Git protocol over a local SSH transport shim, no VPS or sshd changes."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from . import gateway


class GatewayTests(unittest.TestCase):
    def test_invalid_commands_and_symlinks(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root/'demo.git').mkdir()
            (root/'escape.git').symlink_to('/tmp', target_is_directory=True)
            for command in ('', 'bash', 'git-upload-pack /etc', "git-upload-pack '../demo.git'",
                            "git-receive-pack 'demo.git'; id", "git-upload-pack '/demo.git'",
                            "git-upload-pack 'escape.git'", "git-upload-pack 'unknown.git'",
                            "git-upload-pack 'DEMO.git'", "git-upload-pack 'demo.git'\n"):
                with self.subTest(command=command), self.assertRaises(ValueError):
                    gateway.resolve_command(command, root)
            self.assertEqual(gateway.resolve_command("git-upload-pack 'demo.git'", root), ('upload-pack', root/'demo.git'))
        with patch.dict(os.environ, {'GIT_CONFIG_COUNT':'1','GIT_DIR':'/bad','SSH_ORIGINAL_COMMAND':'bad','GIT_PROTOCOL':'version=2'}):
            env=gateway.git_environment()
            self.assertNotIn('GIT_CONFIG_COUNT',env)
            self.assertNotIn('GIT_DIR',env)
            self.assertEqual(env['GIT_PROTOCOL'],'version=2')

    def test_real_clone_push_fetch_and_ref_guards(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            repos=root/'repos';repos.mkdir()
            repo=repos/'demo.git'
            env={**os.environ,'GIT_CONFIG_GLOBAL':'/dev/null','GIT_CONFIG_NOSYSTEM':'1',
                 'GIT_AUTHOR_NAME':'CI','GIT_AUTHOR_EMAIL':'ci@example.invalid',
                 'GIT_COMMITTER_NAME':'CI','GIT_COMMITTER_EMAIL':'ci@example.invalid'}
            def git(*args, cwd=root, ok=True):
                result=subprocess.run(['git',*args],cwd=cwd,env=env,text=True,capture_output=True,timeout=15)
                self.assertEqual(result.returncode==0,ok,result.stderr)
                return result.stdout.strip()
            git('init','--bare','--initial-branch=main',str(repo))
            shim=root/'ssh-shim.py'
            shim.write_text('import os,sys\nfrom pathlib import Path\nsys.path.insert(0,'+repr(str(Path(gateway.__file__).parent))+')\nimport gateway\nos.environ["SSH_ORIGINAL_COMMAND"]=sys.argv[-1]\nsys.exit(gateway.main(Path('+repr(str(repos))+')))\n')
            env['GIT_SSH_COMMAND']=sys.executable+' '+str(shim)
            env['GIT_SSH_VARIANT']='simple'
            remote='panel-git@fixture:demo.git'
            git('clone',remote,'writer')
            writer=root/'writer'
            git('symbolic-ref','HEAD','refs/heads/main',cwd=writer)
            (writer/'hello.txt').write_text('hello\n')
            git('add','hello.txt',cwd=writer);git('commit','-m','first',cwd=writer)
            first=git('rev-parse','HEAD',cwd=writer)
            git('push','origin','main',cwd=writer)
            git('clone',remote,'reader');reader=root/'reader'
            self.assertEqual((reader/'hello.txt').read_text(),'hello\n')
            (writer/'hello.txt').write_text('updated\n')
            git('commit','-am','second',cwd=writer);second=git('rev-parse','HEAD',cwd=writer)
            git('push','origin','main',cwd=writer)
            git('fetch','origin',cwd=reader)
            self.assertEqual(git('rev-parse','origin/main',cwd=reader),second)
            git('push','--force','origin',first+':refs/heads/main',cwd=writer,ok=False)
            git('push','origin',':refs/heads/main',cwd=writer,ok=False)
            self.assertEqual(git('--git-dir='+str(repo),'rev-parse','main'),second)
            git('clone','panel-git@fixture:../demo.git','escape',ok=False)
            # The existing CI can read a bare repository directly through Git.
            git('clone','--bare',str(repo),'ci-cache.git')
            self.assertEqual(git('--git-dir='+str(root/'ci-cache.git'),'rev-parse','main'),second)


if __name__=='__main__':
    unittest.main()
