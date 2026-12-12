export function managedUserInclude() {
  return {
    mailboxPermissions: {
      where: { account: { ownerUserId: null } },
      orderBy: { createdAt: 'asc' as const },
      include: {
        account: {
          select: { id: true, email: true, provider: true, displayName: true },
        },
      },
    },
    groupMemberships: {
      orderBy: { createdAt: 'asc' as const },
      include: {
        group: {
          include: {
            permissions: {
              where: { account: { ownerUserId: null } },
              include: {
                account: {
                  select: { id: true, email: true, provider: true, displayName: true },
                },
              },
            },
          },
        },
      },
    },
  }
}

export function managedGroupInclude() {
  return {
    members: {
      orderBy: { createdAt: 'asc' as const },
      include: {
        user: {
          select: { id: true, email: true, displayName: true, role: true, status: true },
        },
      },
    },
    permissions: {
      where: { account: { ownerUserId: null } },
      orderBy: { createdAt: 'asc' as const },
      include: {
        account: {
          select: { id: true, email: true, provider: true, displayName: true },
        },
      },
    },
  }
}
