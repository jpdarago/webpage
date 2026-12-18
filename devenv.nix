{ pkgs, ... }:
{
  packages = [ pkgs.bun pkgs.typescript ];
  processes.web.exec = "bun run dev";
}
