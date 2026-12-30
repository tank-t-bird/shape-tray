using System;
using System.Diagnostics;
using System.IO;

internal static class ShapeTray
{
    private static int Main(string[] args)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        try
        {
            var start = new ProcessStartInfo(Path.Combine(root, "runtime", "python.exe"));
            start.WorkingDirectory = root;
            start.UseShellExecute = false;
            start.Arguments = "-u src/server.py";
            if (Array.IndexOf(args, "--serve-only") < 0) start.Arguments += " --open";
            Console.Title = "Shape Tray";
            using (var server = Process.Start(start))
            {
                server.WaitForExit();
                if (server.ExitCode == 0) return 0;
            }
        }
        catch (Exception error) { Console.Error.WriteLine(error.Message); }
        Console.Error.WriteLine("Shape Tray could not start. Check the message above, then press Enter.");
        if (!Console.IsInputRedirected) Console.ReadLine();
        return 1;
    }
}
