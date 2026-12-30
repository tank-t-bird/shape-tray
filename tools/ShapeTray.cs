using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

internal static class ShapeTray
{
    private static int Main(string[] args)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        bool serveOnly = Array.IndexOf(args, "--serve-only") >= 0;
        try
        {
            var start = new ProcessStartInfo(Path.Combine(root, "runtime", "python.exe"));
            start.WorkingDirectory = root;
            start.UseShellExecute = false;
            start.CreateNoWindow = true;
            start.Arguments = "-u src/server.py";
            if (!serveOnly) start.Arguments += " --open --launcher-console";
            using (var server = Process.Start(start))
            {
                server.WaitForExit();
                if (server.ExitCode == 0 || server.ExitCode == unchecked((int)0xC000013A)) return 0;
                throw new Exception("Shape Tray could not start. Check the download connection and whether the local port is available.");
            }
        }
        catch (Exception error)
        {
            if (serveOnly) Console.Error.WriteLine(error.Message);
            else MessageBox.Show(error.Message, "Shape Tray", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        return 1;
    }
}
