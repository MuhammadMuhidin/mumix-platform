import unittest
from unittest.mock import patch, Mock
import maintenance_backup as b
import ops

class MaintenanceBackupTests(unittest.TestCase):
    def test_reject_mismatched_passphrase(self):
        with patch.object(b.getpass, "getpass", side_effect=["a"*20, "b"*20]):
            with self.assertRaises(SystemExit):
                b.password()

    def test_accept_matching_passphrase(self):
        with patch.object(b.getpass, "getpass", return_value="a"*20):
            self.assertEqual(b.password(), "a"*20)

    def test_failed_pipe_is_rejected(self):
        a, c = Mock(returncode=1), Mock(returncode=0)
        a.poll.return_value = 1
        c.poll.return_value = 0
        with self.assertRaises(SystemExit):
            b.pipe_checked(a, c)

    def test_update_dispatch(self):
        with patch.dict("os.environ", {"IDENTITY_PROXY_APPROVAL":"ingress-closed"}):
            with patch("proxy_reconfigure.main") as action:
                ops.main("update")
                action.assert_called_once_with(automatic_backup=True)
