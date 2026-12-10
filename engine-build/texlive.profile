# Installation profile for TeX Live's installer. Only what its package manager needs: the packages
# come after it, from texlive-packages.txt. No documentation and no sources, which nothing here reads.
selected_scheme scheme-minimal

TEXDIR /usr/local/texlive/tl
TEXMFLOCAL /usr/local/texlive/texmf-local
TEXMFSYSCONFIG /usr/local/texlive/tl/texmf-config
TEXMFSYSVAR /usr/local/texlive/tl/texmf-var
TEXMFCONFIG ~/.texlive/texmf-config
TEXMFHOME ~/texmf
TEXMFVAR ~/.texlive/texmf-var

binary_x86_64-linux 1

instopt_adjustpath 0
instopt_adjustrepo 0
instopt_letter 0
instopt_portable 0
instopt_write18_restricted 1

tlpdbopt_autobackup 0
tlpdbopt_install_docfiles 0
tlpdbopt_install_srcfiles 0
tlpdbopt_create_formats 1
