"""
Demo seeding is permanently disabled to keep public/tunneled environments safe.
Use `python backend\\scripts\\create_admin.py` to create your own admin account,
and `python backend\\scripts\\cleanup_demo_data.py` to remove any existing demo data.
"""

import sys


def main() -> None:
    print(
        "DISABLED: Demo account and sample order seeding has been permanently turned off.\n"
        "To remove existing demo records, run: python backend\\scripts\\cleanup_demo_data.py\n"
        "To create your own admin account, run: python backend\\scripts\\create_admin.py"
    )
    sys.exit(1)


if __name__ == "__main__":
    main()
