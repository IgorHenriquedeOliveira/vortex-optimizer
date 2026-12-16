// VORTEX Win32 Native Bridge (C++)
// Provides direct NT kernel timer resolution control, standby memory purging,
// and working-set trimming without external runtime dependencies.
//
// Compile with MSVC:
//   cl /O2 /EHsc /Fe:vortex_native.exe vortex_native.cpp advapi32.lib psapi.lib ntdll.lib
// Or with MinGW-w64:
//   g++ -O2 -o vortex_native.exe vortex_native.cpp -ladvapi32 -lpsapi -lntdll

#include <windows.h>
#include <psapi.h>
#include <iostream>
#include <string>

#ifndef NTSTATUS
typedef LONG NTSTATUS;
#endif

typedef NTSTATUS (NTAPI *PFN_NtQueryTimerResolution)(
    PULONG MinimumResolution,
    PULONG MaximumResolution,
    PULONG CurrentResolution
);

typedef NTSTATUS (NTAPI *PFN_NtSetTimerResolution)(
    ULONG DesiredResolution,
    BOOLEAN SetResolution,
    PULONG CurrentResolution
);

typedef NTSTATUS (NTAPI *PFN_NtSetSystemInformation)(
    INT SystemInformationClass,
    PVOID SystemInformation,
    ULONG SystemInformationLength
);

static const INT SystemMemoryListInformation = 80;
static const INT MemoryPurgeStandbyList = 4;

bool EnablePrivilege(LPCWSTR privilegeName) {
    HANDLE hToken = nullptr;
    if (!OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &hToken)) {
        return false;
    }
    LUID luid{};
    if (!LookupPrivilegeValueW(nullptr, privilegeName, &luid)) {
        CloseHandle(hToken);
        return false;
    }
    TOKEN_PRIVILEGES tp{};
    tp.PrivilegeCount = 1;
    tp.Privileges[0].Luid = luid;
    tp.Privileges[0].Attributes = SE_PRIVILEGE_ENABLED;
    BOOL ok = AdjustTokenPrivileges(hToken, FALSE, &tp, sizeof(tp), nullptr, nullptr);
    DWORD err = GetLastError();
    CloseHandle(hToken);
    return ok && err == ERROR_SUCCESS;
}

int QueryTimer() {
    HMODULE ntdll = GetModuleHandleW(L"ntdll.dll");
    if (!ntdll) return 1;
    auto fn = reinterpret_cast<PFN_NtQueryTimerResolution>(
        GetProcAddress(ntdll, "NtQueryTimerResolution")
    );
    if (!fn) return 1;
    ULONG minRes = 0, maxRes = 0, curRes = 0;
    NTSTATUS status = fn(&minRes, &maxRes, &curRes);
    std::cout << "{\"status\":" << status
              << ",\"minMs\":" << (minRes / 10000.0)
              << ",\"maxMs\":" << (maxRes / 10000.0)
              << ",\"currentMs\":" << (curRes / 10000.0) << "}" << std::endl;
    return status == 0 ? 0 : 1;
}

int SetTimer(double ms) {
    HMODULE ntdll = GetModuleHandleW(L"ntdll.dll");
    if (!ntdll) return 1;
    auto fn = reinterpret_cast<PFN_NtSetTimerResolution>(
        GetProcAddress(ntdll, "NtSetTimerResolution")
    );
    if (!fn) return 1;
    ULONG desired = static_cast<ULONG>(ms * 10000.0);
    ULONG actual = 0;
    NTSTATUS status = fn(desired, TRUE, &actual);
    std::cout << "{\"status\":" << status
              << ",\"appliedMs\":" << (actual / 10000.0) << "}" << std::endl;
    return status == 0 ? 0 : 1;
}

int PurgeStandby() {
    EnablePrivilege(L"SeProfileSingleProcessPrivilege");
    HMODULE ntdll = GetModuleHandleW(L"ntdll.dll");
    if (!ntdll) return 1;
    auto fn = reinterpret_cast<PFN_NtSetSystemInformation>(
        GetProcAddress(ntdll, "NtSetSystemInformation")
    );
    if (!fn) return 1;
    INT cmd = MemoryPurgeStandbyList;
    NTSTATUS status = fn(SystemMemoryListInformation, &cmd, sizeof(cmd));
    std::cout << "{\"status\":" << status
              << ",\"purged\":" << (status == 0 ? "true" : "false") << "}" << std::endl;
    return status == 0 ? 0 : 1;
}

int main(int argc, char* argv[]) {
    if (argc < 2) {
        std::cerr << "Usage: vortex_native <query-timer | set-timer <ms> | purge-standby>" << std::endl;
        return 1;
    }
    std::string cmd = argv[1];
    if (cmd == "query-timer") return QueryTimer();
    if (cmd == "set-timer" && argc >= 3) return SetTimer(std::stod(argv[2]));
    if (cmd == "purge-standby") return PurgeStandby();
    return 1;
}
